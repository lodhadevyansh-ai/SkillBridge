import { StudentProfile } from '../models/StudentProfile.js'
import { Application } from '../models/Application.js'
import { Job } from '../models/Job.js'
import { isDatabaseConnected, assertProductionDatabase } from '../config/database.js'
import { AppError } from '../utils/AppError.js'
import { runInTransaction } from '../utils/withTransaction.js'
import {
  validateTransition,
  applyJobStageCounterDelta,
} from '../services/pipelineStateMachine.js'
import {
  APPLICATION_STATUS,
  normalizeApplicationStatus,
  getApplicationStatusLabel,
} from '../constants/applicationStatus.js'

const APPLICATION_LIST_PROJECTION =
  'id jobId studentId recruiterId studentName studentEmail jobTitle company resumeName resumeUrl status appliedAt timeline interview createdAt'
import { jobStore } from './jobStore.js'
import { userStore } from './userStore.js'
import { recruiterStore } from './recruiterStore.js'
import { notificationStore } from './notificationStore.js'
import { emailService } from '../services/emailService.js'
import {
  enrichProfile,
  applySkillVerification,
} from '../services/profileIntelligenceService.js'

export function calculateProfileStrength(profile) {
  if (!profile) return 0
  let score = 0
  if (profile.fullName && profile.email && profile.phone && profile.location) score += 20
  if (profile.headline && profile.about) score += 20
  if (profile.education && profile.education.length > 0) score += 20
  if (profile.skills && profile.skills.length >= 3) score += 15
  if (profile.experience && profile.experience.length > 0) score += 10
  if (profile.projects && profile.projects.length >= 2) {
    score += 15
  } else if (profile.projects && profile.projects.length === 1) {
    score += 10
  }
  if (profile.certifications && profile.certifications.length > 0) {
    score += 5
  }
  return Math.min(100, Math.max(0, score))
}

export async function createDefaultProfile(studentId) {
  const user = studentId
    ? await (userStore.findById ? userStore.findById(studentId) : userStore.getUserById?.(studentId))
    : null
  const fullName = user?.fullName || ''
  const email = user?.email || ''
  const initials = fullName
    ? fullName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'ST'

  return {
    userId: studentId || '',
    fullName,
    email,
    phone: '',
    location: '',
    college: user?.college || '',
    degree: '',
    classOf: '',
    headline: user?.headline || 'SkillBridge Candidate',
    about: '',
    portfolioUrl: '',
    linkedinUrl: '',
    githubUrl: '',
    openToWork: true,
    avatarUrl: null,
    initials,
    title: 'Start your career journey with SkillBridge.',
    description: 'Complete your profile sections to stand out to verified recruiters.',
    resumeUploaded: false,
    resumeFileName: null,
    resumeUpdatedAt: null,
    skills: [],
    normalizedSkills: [],
    education: [],
    experience: [],
    projects: [],
    certifications: [],
    resumes: [],
    savedJobs: [],
    totalExperienceMonths: 0,
    primaryDomain: 'Other',
    profileVersion: 1,
    profileStrength: 20,
    completeness: null,
  }
}

// In-memory state strictly for non-production environments without MONGODB_URI
const memoryData = {
  savedJobs: {},
  applications: {},
  profiles: {},
  activity: {},
  resumes: {},
}

function readMemoryData() {
  return memoryData
}

function formatDateGB(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return String(dateInput)
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function mapApplicationDocToStudentView(doc) {
  if (!doc) return null
  const canonicalStatus = normalizeApplicationStatus(doc.status) || APPLICATION_STATUS.APPLIED
  const appliedOn = doc.appliedOn || formatDateGB(doc.appliedAt || doc.createdAt || new Date())
  const history = Array.isArray(doc.history) && doc.history.length > 0
    ? doc.history
    : Array.isArray(doc.timeline) && doc.timeline.length > 0
      ? doc.timeline
      : [{ status: 'Applied', date: appliedOn, note: 'Application submitted with verified credentials' }]

  return {
    id: doc.id || (doc._id ? doc._id.toString() : ''),
    jobId: doc.jobId,
    studentId: doc.studentId,
    recruiterId: doc.recruiterId,
    role: doc.role || doc.jobTitle || '',
    jobTitle: doc.jobTitle || doc.role || '',
    company: doc.company || '',
    logo: doc.logo || (doc.company ? doc.company[0] : 'S'),
    appliedOn,
    appliedAt: doc.appliedAt ? new Date(doc.appliedAt).toISOString() : null,
    status: canonicalStatus,
    currentStageId: doc.currentStageId || canonicalStatus,
    statusLabel: doc.statusLabel || getApplicationStatusLabel(canonicalStatus),
    rejectionReason: doc.rejectionReason || null,
    hiredAt: doc.hiredAt ? new Date(doc.hiredAt).toISOString() : null,
    offerDetails: doc.offerDetails || null,
    latestUpdate: doc.latestUpdate || `Status: ${getApplicationStatusLabel(canonicalStatus)}`,
    matchScore: doc.matchScore ?? 90,
    stipend: doc.stipend || 'Competitive',
    resumeName: doc.resumeName || 'Resume.pdf',
    resumeUrl: doc.resumeUrl || '',
    coverLetter: doc.coverLetter || null,
    portfolioUrl: doc.portfolioUrl || null,
    phone: doc.phone || doc.studentPhone || null,
    interview: doc.interview || null,
    stageHistory: Array.isArray(doc.stageHistory) ? doc.stageHistory : [],
    timeline: doc.timeline || [],
    history,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  }
}

export const studentStore = {
  readData: readMemoryData,

  async getStudentDashboard(studentId) {
    assertProductionDatabase()

    if (!studentId) {
      return {
        stats: {
          applicationsSent: { value: 0, trend: 'Get started', trendDirection: 'up', label: 'Applications sent' },
          inReview: { value: 0, subtitle: 'No pending reviews', label: 'In review' },
          interviews: { value: 0, subtitle: 'No upcoming interviews', label: 'Interviews' },
          savedJobs: { value: 0, subtitle: 'No saved opportunities', label: 'Saved opportunities' },
        },
        profile: {
          profileStrength: 20,
          resumeUploaded: false,
          resumeFileName: null,
          resumeUpdatedAt: null,
          title: 'Welcome to SkillBridge.',
          description: 'Complete your profile to get discovered by verified recruiters.',
        },
        careerActivity: [],
        upcomingInterview: null,
        recommendedJobs: [],
        recentApplications: [],
        learningResource: {
          tag: 'CAREER GUIDE',
          title: 'Start your application journey',
          description: 'Explore verified roles and connect with hiring partners.',
          badges: ['Free guide', '3 min read'],
          actionText: 'Explore opportunities →',
          href: '/student/jobs',
        },
      }
    }

    const [studentApps, studentSaved, profile, allJobs] = await Promise.all([
      this.getApplications(studentId),
      this.getSavedJobIds(studentId),
      this.getProfile(studentId),
      jobStore.getAllJobs(),
    ])

    const activity = isDatabaseConnected() ? [] : memoryData.activity[studentId] || []

    const totalAppsCount = studentApps.length
    const inReviewCount = studentApps.filter(
      (a) =>
        a.status === APPLICATION_STATUS.SCREENING ||
        a.status === APPLICATION_STATUS.APPLIED ||
        a.status === APPLICATION_STATUS.SHORTLISTED
    ).length
    const interviewsCount = studentApps.filter((a) => a.status === APPLICATION_STATUS.INTERVIEW).length
    const savedJobsCount = studentSaved.length

    const interviewApp = studentApps.find((a) => a.interview) || null
    const recommendedJobs = allJobs.slice(0, 4).map((job) => ({
      ...job,
      isSaved: studentSaved.includes(job.id),
    }))

    return {
      stats: {
        applicationsSent: {
          value: totalAppsCount,
          trend: totalAppsCount > 0 ? `${totalAppsCount} active` : 'Start applying today',
          trendDirection: 'up',
          label: 'Applications sent',
        },
        inReview: {
          value: inReviewCount,
          subtitle: inReviewCount > 0 ? `${inReviewCount} under review` : 'No pending reviews',
          label: 'In review',
        },
        interviews: {
          value: interviewsCount,
          subtitle: interviewApp?.interview?.date
            ? `Next on ${interviewApp.interview.date}`
            : 'No upcoming interviews',
          label: 'Interviews',
        },
        savedJobs: {
          value: savedJobsCount,
          subtitle: savedJobsCount > 0 ? `${savedJobsCount} saved` : 'Save jobs to track them',
          label: 'Saved opportunities',
        },
      },
      profile: {
        ...profile,
        profileStrength: calculateProfileStrength(profile),
      },
      careerActivity: activity,
      upcomingInterview: interviewApp?.interview || null,
      recommendedJobs,
      recentApplications: studentApps.slice(0, 5),
      learningResource: {
        tag: 'KEEP GROWING',
        title: 'Build your career edge',
        description: 'Explore opportunities, connect with top companies, and launch your career.',
        badges: ['Verified roles', 'Direct hiring'],
        actionText: 'Find opportunities →',
        href: '/student/jobs',
      },
    }
  },

  async hasSavedJob(studentId, jobId) {
    assertProductionDatabase()
    if (!studentId) return false
    const saved = await this.getSavedJobIds(studentId)
    return saved.includes(jobId)
  },

  async getSavedJobIds(studentId) {
    assertProductionDatabase()
    if (!studentId) return []

    if (isDatabaseConnected()) {
      const doc = await StudentProfile.findOne({ userId: studentId }).select('savedJobs').lean()
      return Array.isArray(doc?.savedJobs) ? doc.savedJobs : []
    }

    return memoryData.savedJobs[studentId] || []
  },

  async toggleSaveJob(studentId, jobId) {
    assertProductionDatabase()
    if (!studentId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    if (isDatabaseConnected()) {
      let profile = await StudentProfile.findOne({ userId: studentId })
      if (!profile) {
        const defaults = await createDefaultProfile(studentId)
        profile = await StudentProfile.create(defaults)
      }

      const saved = Array.isArray(profile.savedJobs) ? [...profile.savedJobs] : []
      const idx = saved.indexOf(jobId)
      let isSaved = false
      if (idx > -1) {
        saved.splice(idx, 1)
        isSaved = false
      } else {
        saved.push(jobId)
        isSaved = true
      }
      profile.savedJobs = saved
      await profile.save()

      return {
        jobId,
        isSaved,
        savedCount: saved.length,
      }
    }

    if (!memoryData.savedJobs[studentId]) {
      memoryData.savedJobs[studentId] = []
    }

    const idx = memoryData.savedJobs[studentId].indexOf(jobId)
    let isSaved = false
    if (idx > -1) {
      memoryData.savedJobs[studentId].splice(idx, 1)
      isSaved = false
    } else {
      memoryData.savedJobs[studentId].push(jobId)
      isSaved = true
    }

    return {
      jobId,
      isSaved,
      savedCount: memoryData.savedJobs[studentId].length,
    }
  },

  async getApplications(studentId, { status = 'all', search = '' } = {}) {
    assertProductionDatabase()
    if (!studentId) return []

    let apps = []
    if (isDatabaseConnected()) {
      const docs = await Application.find({ studentId })
        .select(APPLICATION_LIST_PROJECTION)
        .sort({ appliedAt: -1, createdAt: -1 })
        .lean()
      apps = docs.map(mapApplicationDocToStudentView)
    } else {
      apps = (memoryData.applications[studentId] || []).map((a) => ({
        ...a,
        status: normalizeApplicationStatus(a.status) || APPLICATION_STATUS.APPLIED,
      }))
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase()
      apps = apps.filter(
        (a) =>
          (a.role || '').toLowerCase().includes(q) ||
          (a.company || '').toLowerCase().includes(q)
      )
    }

    if (status && status !== 'all') {
      const canonicalFilter = normalizeApplicationStatus(status)
      if (canonicalFilter) {
        apps = apps.filter((a) => a.status === canonicalFilter)
      } else {
        apps = []
      }
    }

    return apps
  },

  async getApplicationById(studentId, applicationId) {
    assertProductionDatabase()
    if (!studentId) return null

    let app = null
    if (isDatabaseConnected()) {
      const doc = await Application.findOne({ id: applicationId, studentId }).lean()
      app = mapApplicationDocToStudentView(doc)
    } else {
      const apps = memoryData.applications[studentId] || []
      app = apps.find((a) => a.id === applicationId) || null
    }

    if (!app) return null

    if (!app.history || app.history.length === 0) {
      app.history = [
        { status: 'Applied', date: app.appliedOn, note: 'Application submitted with verified credentials' },
        { status: app.statusLabel || app.status, date: app.appliedOn, note: app.latestUpdate || 'Status update logged' },
      ]
    }

    return app
  },

  async withdrawApplication(studentId, applicationId, reason = '') {
    assertProductionDatabase()
    if (!studentId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    const today = formatDateGB(new Date())
    const withdrawnReason = reason || 'Withdrawn by candidate'

    if (isDatabaseConnected()) {
      return runInTransaction(
        async (session) => {
          const doc = await Application.findOne({ id: applicationId, studentId }).session(session)
          if (!doc) {
            throw new AppError(`Application with ID '${applicationId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
          }
          const prevStatus = normalizeApplicationStatus(doc.status) || APPLICATION_STATUS.APPLIED
          if (prevStatus === APPLICATION_STATUS.WITHDRAWN) {
            throw new AppError('This application has already been withdrawn.', 400, 'ALREADY_WITHDRAWN')
          }

          const validation = validateTransition({
            fromStage: prevStatus,
            toStage: APPLICATION_STATUS.WITHDRAWN,
            actorRole: 'student',
            reason: withdrawnReason,
          })

          const now = new Date()
          doc.status = APPLICATION_STATUS.WITHDRAWN
          doc.currentStageId = APPLICATION_STATUS.WITHDRAWN
          if (!Array.isArray(doc.stageHistory)) doc.stageHistory = []
          doc.stageHistory.push({
            fromStage: prevStatus,
            toStage: APPLICATION_STATUS.WITHDRAWN,
            changedBy: String(studentId),
            actorRole: 'student',
            reason: validation.sanitizedReason,
            overrideTerminal: false,
            timestamp: now,
          })
          doc.timeline.push({
            status: 'Withdrawn',
            date: today,
            note: validation.sanitizedReason,
          })
          await doc.save({ session })

          // Atomically adjust Job counters without allowing negative values
          const jobDoc = await Job.findOne({ id: doc.jobId }).session(session)
          if (jobDoc) {
            applyJobStageCounterDelta(jobDoc, prevStatus, APPLICATION_STATUS.WITHDRAWN)
            await jobDoc.save({ session })
          }

          const mapped = mapApplicationDocToStudentView(doc.toObject())
          mapped.withdrawnAt = today
          mapped.withdrawnReason = withdrawnReason
          mapped.latestUpdate = `Withdrawn: ${withdrawnReason}`
          return mapped
        },
        { operationName: 'withdrawApplication' }
      )
    }

    if (!memoryData.applications[studentId]) {
      memoryData.applications[studentId] = []
    }

    const app = memoryData.applications[studentId].find((a) => a.id === applicationId)
    if (!app) {
      throw new AppError(`Application with ID '${applicationId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
    }

    if (normalizeApplicationStatus(app.status) === APPLICATION_STATUS.WITHDRAWN) {
      throw new AppError('This application has already been withdrawn.', 400, 'ALREADY_WITHDRAWN')
    }

    app.status = APPLICATION_STATUS.WITHDRAWN
    app.statusLabel = getApplicationStatusLabel(APPLICATION_STATUS.WITHDRAWN)
    app.withdrawnAt = today
    app.withdrawnReason = withdrawnReason
    app.latestUpdate = `Withdrawn: ${withdrawnReason}`
    if (!app.history) app.history = []
    app.history.push({ status: 'Withdrawn', date: today, note: withdrawnReason })
    return app
  },

  async resetApplicationStatus(studentId, applicationId, status = APPLICATION_STATUS.APPLIED) {
    assertProductionDatabase()
    if (!studentId) return null
    const canonical = normalizeApplicationStatus(status) || APPLICATION_STATUS.APPLIED

    if (isDatabaseConnected()) {
      const doc = await Application.findOneAndUpdate(
        { id: applicationId, studentId },
        { $set: { status: canonical } },
        { new: true }
      ).lean()
      return mapApplicationDocToStudentView(doc)
    }

    const app = (memoryData.applications[studentId] || []).find((a) => a.id === applicationId)
    if (app) {
      app.status = canonical
      app.statusLabel = getApplicationStatusLabel(canonical)
    }
    return app || null
  },

  async getApplicationStats(studentId) {
    assertProductionDatabase()
    if (!studentId) {
      return { total: 0, underReview: 0, shortlisted: 0, interviews: 0, selected: 0, rejected: 0, withdrawn: 0 }
    }
    const all = await this.getApplications(studentId)

    return {
      total: all.length,
      underReview: all.filter(
        (a) => a.status === APPLICATION_STATUS.SCREENING || a.status === APPLICATION_STATUS.APPLIED
      ).length,
      shortlisted: all.filter((a) => a.status === APPLICATION_STATUS.SHORTLISTED).length,
      interviews: all.filter((a) => a.status === APPLICATION_STATUS.INTERVIEW).length,
      selected: all.filter(
        (a) => a.status === APPLICATION_STATUS.OFFER || a.status === APPLICATION_STATUS.HIRED
      ).length,
      rejected: all.filter((a) => a.status === APPLICATION_STATUS.REJECTED).length,
      withdrawn: all.filter((a) => a.status === APPLICATION_STATUS.WITHDRAWN).length,
    }
  },

  async getStudentDashboardStats(studentId) {
    assertProductionDatabase()
    if (!studentId) {
      return {
        totalApplications: 0,
        underReview: 0,
        shortlisted: 0,
        interviews: 0,
        savedJobs: 0,
      }
    }

    const [studentApps, studentSaved] = await Promise.all([
      this.getApplications(studentId),
      this.getSavedJobIds(studentId),
    ])

    return {
      totalApplications: studentApps.length,
      underReview: studentApps.filter(
        (a) => a.status === APPLICATION_STATUS.SCREENING || a.status === APPLICATION_STATUS.APPLIED
      ).length,
      shortlisted: studentApps.filter((a) => a.status === APPLICATION_STATUS.SHORTLISTED).length,
      interviews: studentApps.filter((a) => a.status === APPLICATION_STATUS.INTERVIEW).length,
      savedJobs: studentSaved.length,
    }
  },

  async updateApplicationStage(studentId, applicationId, newStage, note = '', changedBy = 'Recruiter') {
    assertProductionDatabase()
    if (!studentId) return null

    const canonical = normalizeApplicationStatus(newStage)
    if (!canonical) {
      throw new AppError(`Invalid application status '${newStage}'.`, 400, 'INVALID_APPLICATION_STATUS')
    }
    const label = getApplicationStatusLabel(canonical)
    const today = formatDateGB(new Date())

    if (isDatabaseConnected()) {
      const doc = await Application.findOne({ id: applicationId, studentId })
      if (!doc) return null
      doc.status = canonical
      doc.timeline.push({
        status: label,
        date: today,
        note: note || `Updated by ${changedBy}`,
      })
      await doc.save()
      return mapApplicationDocToStudentView(doc.toObject())
    }

    const app = (memoryData.applications[studentId] || []).find((a) => a.id === applicationId)
    if (!app) return null

    app.status = canonical
    app.statusLabel = label
    app.latestUpdate = note || `Status updated to ${label}`
    if (!Array.isArray(app.history)) app.history = []
    app.history.push({ status: label, date: today, note: note || `Updated by ${changedBy}` })
    return app
  },

  async hasApplied(studentId, jobId) {
    assertProductionDatabase()
    if (!studentId) return false

    if (isDatabaseConnected()) {
      const count = await Application.countDocuments({
        studentId,
        jobId,
        status: { $ne: APPLICATION_STATUS.WITHDRAWN },
      })
      return count > 0
    }

    const studentApps = memoryData.applications[studentId] || []
    return studentApps.some(
      (a) => a.jobId === jobId && normalizeApplicationStatus(a.status) !== APPLICATION_STATUS.WITHDRAWN
    )
  },

  async applyToJob(studentId, job, payload = {}) {
    assertProductionDatabase()
    if (!studentId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    const alreadyApplied = await this.hasApplied(studentId, job.id)
    if (alreadyApplied) {
      throw new AppError(
        'You have already submitted an application for this position.',
        409,
        'ALREADY_APPLIED'
      )
    }

    const today = formatDateGB(new Date())
    const appId = `app-${Date.now()}`
    const studentProfile = await this.getProfile(studentId)
    const studentUser = await (userStore.findById ? userStore.findById(studentId) : null)

    const newApp = {
      id: appId,
      jobId: job.id,
      studentId,
      recruiterId: job.recruiterId || 'usr_recruiter_meera',
      role: job.title,
      jobTitle: job.title,
      company: job.company,
      logo: job.logo || (job.company ? job.company[0] : 'S'),
      appliedOn: today,
      status: APPLICATION_STATUS.APPLIED,
      currentStageId: APPLICATION_STATUS.APPLIED,
      statusLabel: getApplicationStatusLabel(APPLICATION_STATUS.APPLIED),
      latestUpdate: 'Application submitted · Awaiting recruiter review',
      matchScore: job.matchScore || 90,
      stipend: job.stipend || 'Competitive',
      resumeName: payload.resumeName || 'Resume.pdf',
      resumeUrl: payload.resumeUrl || '',
      coverLetter: payload.coverLetter || null,
      portfolioUrl: payload.portfolioUrl || null,
      phone: payload.phone || studentProfile.phone || null,
      timeline: [
        { status: 'Applied', date: today, note: `Submitted with ${payload.resumeName || 'primary resume'}` },
        { status: 'In Review', date: today, note: 'Queued for recruiter review' },
      ],
      history: [
        { status: 'Applied', date: today, note: `Submitted with ${payload.resumeName || 'primary resume'}` },
        { status: 'In Review', date: today, note: 'Queued for recruiter review' },
      ],
      createdAt: new Date().toISOString(),
    }

    if (isDatabaseConnected()) {
      await runInTransaction(
        async (session) => {
          const liveJob = await Job.findOne({ id: job.id }).session(session)
          if (liveJob && (liveJob.isArchived || liveJob.deletedAt || liveJob.status === 'Closed')) {
            throw new AppError(
              'This opportunity is archived or closed and is no longer accepting applications.',
              400,
              'JOB_NOT_ACCEPTING_APPLICATIONS'
            )
          }

          await Application.create(
            [
              {
                id: appId,
                jobId: job.id,
                studentId,
                recruiterId: job.recruiterId || 'usr_recruiter_meera',
                studentName: studentUser?.fullName || studentProfile.fullName || 'Candidate',
                studentEmail: studentUser?.email || studentProfile.email || '',
                studentPhone: payload.phone || studentProfile.phone || '',
                jobTitle: job.title,
                company: job.company,
                resumeUrl: payload.resumeUrl || '',
                resumeName: payload.resumeName || 'Resume.pdf',
                status: APPLICATION_STATUS.APPLIED,
                currentStageId: APPLICATION_STATUS.APPLIED,
                appliedAt: new Date(),
                stageHistory: [
                  {
                    fromStage: null,
                    toStage: APPLICATION_STATUS.APPLIED,
                    changedBy: String(studentId),
                    actorRole: 'student',
                    reason: `Submitted with ${payload.resumeName || 'primary resume'}`,
                    overrideTerminal: false,
                    timestamp: new Date(),
                  },
                ],
                timeline: newApp.timeline,
                notes: [],
                interview: null,
              },
            ],
            { session }
          )

          await Job.updateOne(
            { id: job.id },
            { $inc: { applicantsCount: 1, 'stageCounts.applied': 1 } },
            { session }
          )

          await notificationStore.createNotification({
            userId: studentId,
            type: 'application_submitted',
            title: 'Application Submitted',
            message: `Your application for ${job.title} at ${job.company} was submitted successfully.`,
            link: '/student/applications',
            metadata: { jobId: job.id, role: job.title, company: job.company },
            session,
          })

          if (job.recruiterId) {
            await notificationStore.createNotification({
              userId: job.recruiterId,
              type: 'new_application',
              title: 'New Candidate Application',
              message: `A candidate submitted an application for ${job.title}.`,
              link: `/recruiter/candidates?jobId=${job.id}`,
              metadata: { jobId: job.id, role: job.title },
              session,
            })
          }
        },
        { operationName: 'applyToJob' }
      )
    } else {
      if (!memoryData.applications[studentId]) {
        memoryData.applications[studentId] = []
      }
      memoryData.applications[studentId].unshift(newApp)

      if (!memoryData.activity[studentId]) memoryData.activity[studentId] = []
      if (memoryData.activity[studentId].length > 0) {
        const last = memoryData.activity[studentId][memoryData.activity[studentId].length - 1]
        last.applications = (last.applications || 0) + 1
      }

      // Sync candidate record to recruiter in-memory store for non-DB test mode
      try {
        if (job.recruiterId) {
          await recruiterStore.recordApplication(job.recruiterId, {
            id: newApp.id,
            studentId,
            candidateId: studentId,
            candidateName: studentUser?.fullName || studentProfile.fullName || 'Candidate',
            initials: studentProfile.initials || 'ST',
            email: studentUser?.email || studentProfile.email || 'student@university.edu',
            college: studentProfile.college || 'Engineering Institute',
            graduationYear: studentProfile.classOf || 2026,
            location: studentProfile.location || 'India',
            roleApplied: job.title,
            jobId: job.id,
            appliedDate: today,
            matchScore: job.matchScore || 90,
            stage: APPLICATION_STATUS.APPLIED,
            stageLabel: getApplicationStatusLabel(APPLICATION_STATUS.APPLIED),
            skills: studentProfile.skills?.map((s) => (typeof s === 'string' ? s : s.name)) || [],
            resumeUrl: payload.resumeUrl || null,
            resumeName: payload.resumeName || 'Resume.pdf',
            notes: [],
            statusHistory: [
              {
                stage: APPLICATION_STATUS.APPLIED,
                stageLabel: getApplicationStatusLabel(APPLICATION_STATUS.APPLIED),
                changedAt: `${today}, 10:00 AM`,
                changedBy: 'Candidate (Self)',
                note: 'Application submitted with verified credentials.',
              },
            ],
          })
        }
      } catch (recErr) {
        console.warn('Could not record application in recruiter store:', recErr.message)
      }
    }

    // Trigger in-memory notifications (DB notifications already created atomically in transaction above) & confirmation email
    try {
      if (!isDatabaseConnected()) {
        notificationStore.createNotification({
          userId: studentId,
          type: 'application_submitted',
          title: 'Application Submitted',
          message: `Your application for ${job.title} at ${job.company} was submitted successfully.`,
          link: '/student/applications',
          metadata: { jobId: job.id, role: job.title, company: job.company },
        })

        if (job.recruiterId) {
          notificationStore.createNotification({
            userId: job.recruiterId,
            type: 'new_application',
            title: 'New Candidate Application',
            message: `A candidate submitted an application for ${job.title}.`,
            link: `/recruiter/candidates?jobId=${job.id}`,
            metadata: { jobId: job.id, role: job.title },
          })
        }
      }

      const studentEmail = studentUser?.email || payload.email || 'candidate@skillbridge.io'
      const studentName = studentUser?.fullName || payload.name || 'Candidate'

      emailService
        .sendApplicationSubmissionEmail({
          studentName,
          email: studentEmail,
          role: job.title,
          company: job.company,
          appliedDate: today,
          resumeName: payload.resumeName || 'Verified_Resume.pdf',
          applicationId: newApp.id,
        })
        .catch((err) => console.warn('Could not dispatch application confirmation email:', err.message))
    } catch (e) {
      console.error('Error triggering application notification:', e)
    }

    return newApp
  },

  async getSavedJobs(studentId, { search = '', type = 'all', sort = 'recent' } = {}) {
    assertProductionDatabase()
    if (!studentId) {
      return {
        jobs: [],
        stats: { total: 0, newSinceLastVisit: 0, closingThisWeek: 0 },
        counts: { all: 0, internships: 0, jobs: 0 },
      }
    }

    const [savedJobIds, allJobs] = await Promise.all([
      this.getSavedJobIds(studentId),
      jobStore.getAllJobs(),
    ])

    const refDate = new Date('2026-11-01T00:00:00Z').getTime()

    let jobs = savedJobIds
      .map((id) => {
        const job = allJobs.find((j) => j.id === id)
        if (!job) return null

        let deadlineStatus = 'active'
        let statusBadge = 'Active'
        let isExpired = false
        let isClosingSoon = false

        if (job.deadline) {
          const deadlineTime = new Date(job.deadline).getTime()
          const diffDays = Math.round((deadlineTime - refDate) / (1000 * 60 * 60 * 24))
          if (diffDays < 0) {
            deadlineStatus = 'closed'
            statusBadge = 'Applications closed'
            isExpired = true
          } else if (diffDays <= 4) {
            deadlineStatus = 'closing-soon'
            statusBadge = 'Closing soon'
            isClosingSoon = true
          }
        }

        return {
          ...job,
          isSaved: true,
          deadlineStatus,
          statusBadge,
          isExpired,
          isClosingSoon,
        }
      })
      .filter(Boolean)

    const totalCount = jobs.length
    const internshipCount = jobs.filter((j) => j.type === 'Internship').length
    const jobCount = jobs.filter((j) => j.type === 'Full-time' || j.type === 'Part-time').length
    const closingThisWeekCount = jobs.filter((j) => j.isClosingSoon).length

    if (type === 'internships') {
      jobs = jobs.filter((j) => j.type === 'Internship')
    } else if (type === 'jobs') {
      jobs = jobs.filter((j) => j.type === 'Full-time' || j.type === 'Part-time')
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase()
      jobs = jobs.filter(
        (j) =>
          (j.title || '').toLowerCase().includes(q) ||
          (j.company || '').toLowerCase().includes(q) ||
          (j.location || '').toLowerCase().includes(q) ||
          (j.skills && j.skills.some((s) => s.toLowerCase().includes(q)))
      )
    }

    if (sort === 'deadline') {
      jobs.sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
    } else if (sort === 'match') {
      jobs.sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0))
    }

    return {
      jobs,
      stats: {
        total: totalCount,
        newSinceLastVisit: 0,
        closingThisWeek: closingThisWeekCount,
      },
      counts: {
        all: totalCount,
        internships: internshipCount,
        jobs: jobCount,
      },
    }
  },

  async removeSavedJob(studentId, jobId) {
    assertProductionDatabase()
    if (!studentId) return { jobId, isSaved: false, savedCount: 0 }

    if (isDatabaseConnected()) {
      const doc = await StudentProfile.findOneAndUpdate(
        { userId: studentId },
        { $pull: { savedJobs: jobId } },
        { new: true }
      )
        .select('savedJobs')
        .lean()
      return {
        jobId,
        isSaved: false,
        savedCount: Array.isArray(doc?.savedJobs) ? doc.savedJobs.length : 0,
      }
    }

    if (!memoryData.savedJobs[studentId]) {
      memoryData.savedJobs[studentId] = []
    }
    const idx = memoryData.savedJobs[studentId].indexOf(jobId)
    if (idx > -1) {
      memoryData.savedJobs[studentId].splice(idx, 1)
    }
    return {
      jobId,
      isSaved: false,
      savedCount: memoryData.savedJobs[studentId].length,
    }
  },

  async getProfile(studentId) {
    assertProductionDatabase()
    if (!studentId) return createDefaultProfile(null)

    if (isDatabaseConnected()) {
      let doc = await StudentProfile.findOne({ userId: studentId }).lean()
      if (!doc) {
        const defaults = await createDefaultProfile(studentId)
        const created = await StudentProfile.create(defaults)
        doc = created.toObject()
      }
      doc.profileStrength = calculateProfileStrength(doc)
      return doc
    }

    let profile = memoryData.profiles[studentId]
    if (!profile || !profile.skills) {
      profile = await createDefaultProfile(studentId)
      memoryData.profiles[studentId] = profile
    }
    profile.profileStrength = calculateProfileStrength(profile)
    return profile
  },

  async updateProfile(studentId, updates = {}, options = {}) {
    assertProductionDatabase()
    if (!studentId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    // Never trust client-provided calculated intelligence fields
    const sanitizedUpdates = { ...updates }
    if (!options.allowCalculatedFields) {
      delete sanitizedUpdates.totalExperienceMonths
      delete sanitizedUpdates.primaryDomain
      delete sanitizedUpdates.profileStrength
      delete sanitizedUpdates.profileVersion
      delete sanitizedUpdates.completeness
      delete sanitizedUpdates.normalizedSkills
    }

    if (isDatabaseConnected()) {
      const current = await this.getProfile(studentId)
      const merged = {
        ...current,
        ...sanitizedUpdates,
        userId: studentId,
      }
      const intelligence = enrichProfile(merged, {
        incomingSkills: Array.isArray(sanitizedUpdates.skills) ? sanitizedUpdates.skills : null,
        skillSource: options.skillSource || 'manual',
        skillVerified: options.skillVerified ?? true,
      })
      Object.assign(merged, intelligence)

      const doc = await StudentProfile.findOneAndUpdate(
        { userId: studentId },
        { $set: merged },
        { upsert: true, new: true }
      ).lean()
      return doc
    }

    const current = memoryData.profiles[studentId] || (await createDefaultProfile(studentId))
    const updated = {
      ...current,
      ...sanitizedUpdates,
      updatedAt: new Date().toISOString(),
    }
    const intelligence = enrichProfile(updated, {
      incomingSkills: Array.isArray(sanitizedUpdates.skills) ? sanitizedUpdates.skills : null,
      skillSource: options.skillSource || 'manual',
      skillVerified: options.skillVerified ?? true,
    })
    Object.assign(updated, intelligence)
    memoryData.profiles[studentId] = updated
    return updated
  },

  async verifyProfileSkills(studentId, { action, skillIds = [], canonicalNames = [] }) {
    assertProductionDatabase()
    if (!studentId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    const current = await this.getProfile(studentId)
    const verificationResult = applySkillVerification(current, {
      action,
      skillIds,
      canonicalNames,
    })

    if (verificationResult.matchedCount === 0) {
      throw new AppError(
        'No matching skill was found on your profile to verify or reject.',
        404,
        'SKILL_NOT_FOUND'
      )
    }

    const intelligenceFields = {
      skills: verificationResult.skills,
      normalizedSkills: verificationResult.normalizedSkills,
      totalExperienceMonths: verificationResult.totalExperienceMonths,
      primaryDomain: verificationResult.primaryDomain,
      profileStrength: verificationResult.profileStrength,
      completeness: verificationResult.completeness,
      profileVersion: verificationResult.profileVersion,
    }

    if (isDatabaseConnected()) {
      const updated = await StudentProfile.findOneAndUpdate(
        { userId: studentId },
        { $set: intelligenceFields },
        { upsert: true, new: true }
      ).lean()
      return updated
    }

    const updated = {
      ...current,
      ...intelligenceFields,
      updatedAt: new Date().toISOString(),
    }
    memoryData.profiles[studentId] = updated
    return updated
  },

  async getResumes(studentId) {
    assertProductionDatabase()
    if (!studentId) return []
    const profile = await this.getProfile(studentId)
    return profile.resumes || []
  },

  async addResume(studentId, resumeData) {
    assertProductionDatabase()
    if (!studentId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    const profile = await this.getProfile(studentId)
    const resumes = Array.isArray(profile.resumes) ? [...profile.resumes] : []
    const isFirst = resumes.length === 0
    const isDefault = Boolean(resumeData.isDefault || isFirst)

    if (isDefault) {
      resumes.forEach((r) => {
        r.isDefault = false
      })
    }

    const newResume = {
      id: `res-${Date.now()}`,
      name: resumeData.name,
      originalName: resumeData.originalName || resumeData.name,
      fileSize: resumeData.fileSize || 102400,
      fileSizeFormatted: resumeData.fileSizeFormatted || '100 KB',
      size: resumeData.fileSizeFormatted || '100 KB',
      fileType: resumeData.fileType || 'application/pdf',
      uploadedAt: formatDateGB(new Date()),
      url: resumeData.url || '',
      publicId: resumeData.publicId || '',
      isDefault,
    }

    resumes.unshift(newResume)
    await this.updateProfile(studentId, {
      resumes,
      resumeUploaded: true,
      resumeFileName: newResume.name,
      resumeUpdatedAt: `Updated ${newResume.uploadedAt} · ${newResume.fileSizeFormatted}`,
    })

    return newResume
  },

  async deleteResume(studentId, resumeId) {
    assertProductionDatabase()
    if (!studentId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    const profile = await this.getProfile(studentId)
    const resumes = Array.isArray(profile.resumes) ? [...profile.resumes] : []
    const index = resumes.findIndex((r) => r.id === resumeId)
    if (index === -1) {
      throw new AppError('Resume not found', 404, 'RESOURCE_NOT_FOUND')
    }

    const deleted = resumes.splice(index, 1)[0]
    let resumeUploaded = profile.resumeUploaded
    let resumeFileName = profile.resumeFileName
    let resumeUpdatedAt = profile.resumeUpdatedAt

    if (deleted.isDefault && resumes.length > 0) {
      resumes[0].isDefault = true
      resumeFileName = resumes[0].name
      resumeUpdatedAt = `Updated ${resumes[0].uploadedAt} · ${resumes[0].fileSizeFormatted || resumes[0].size || ''}`
    } else if (resumes.length === 0) {
      resumeUploaded = false
      resumeFileName = null
      resumeUpdatedAt = null
    }

    await this.updateProfile(studentId, {
      resumes,
      resumeUploaded,
      resumeFileName,
      resumeUpdatedAt,
    })

    return { success: true, deletedResumeId: resumeId }
  },

  async setDefaultResume(studentId, resumeId) {
    assertProductionDatabase()
    if (!studentId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    const profile = await this.getProfile(studentId)
    const resumes = Array.isArray(profile.resumes) ? [...profile.resumes] : []
    const target = resumes.find((r) => r.id === resumeId)
    if (!target) {
      throw new AppError('Resume not found', 404, 'RESOURCE_NOT_FOUND')
    }

    resumes.forEach((r) => {
      r.isDefault = r.id === resumeId
    })

    await this.updateProfile(studentId, {
      resumes,
      resumeFileName: target.name,
      resumeUpdatedAt: `Updated ${target.uploadedAt} · ${target.fileSizeFormatted || target.size || ''}`,
    })

    return target
  },

  async deleteStudentData(studentId, email = null) {
    assertProductionDatabase()
    if (!studentId) return { resumes: [], avatarUrl: null }

    if (isDatabaseConnected()) {
      const profile = await StudentProfile.findOne({ userId: studentId }).lean()
      const studentResumes = profile?.resumes || []
      const avatarUrl = profile?.avatarUrl || null

      await Promise.all([
        StudentProfile.deleteOne({ userId: studentId }),
        Application.deleteMany({ studentId }),
      ])

      return { resumes: studentResumes, avatarUrl }
    }

    const profile = memoryData.profiles[studentId] || {}
    const studentResumes = memoryData.resumes?.[studentId] || profile.resumes || []
    const avatarUrl = profile.avatarUrl || null

    delete memoryData.savedJobs[studentId]
    delete memoryData.applications[studentId]
    delete memoryData.profiles[studentId]
    delete memoryData.activity[studentId]
    delete memoryData.resumes[studentId]

    // Clean up in-memory recruiter pipeline references without touching disk
    if (recruiterStore.removeStudentApplications) {
      await recruiterStore.removeStudentApplications(studentId, email)
    }

    return { resumes: studentResumes, avatarUrl }
  },
}
