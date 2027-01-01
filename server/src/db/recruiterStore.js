import { RecruiterProfile } from '../models/RecruiterProfile.js'
import { Job } from '../models/Job.js'
import { Application } from '../models/Application.js'
import { isDatabaseConnected, assertProductionDatabase } from '../config/database.js'
import { AppError } from '../utils/AppError.js'
import { runInTransaction } from '../utils/withTransaction.js'
import { parsePagination, buildPaginationMeta } from '../utils/pagination.js'
import {
  APPLICATION_STATUS,
  normalizeApplicationStatus,
  getApplicationStatusLabel,
} from '../constants/applicationStatus.js'

const RECRUITER_JOB_PROJECTION =
  'id title company recruiterId type arrangement location stipend minSalary experience skills applicantsCount shortlistedCount status closesOn isArchived deletedAt createdAt'
const RECRUITER_CANDIDATE_PROJECTION =
  'id jobId studentId recruiterId studentName studentEmail studentPhone jobTitle company resumeName resumeUrl status appliedAt timeline notes interview createdAt'
import { jobStore } from './jobStore.js'
import { userStore } from './userStore.js'
import { studentStore } from './studentStore.js'
import { notificationStore } from './notificationStore.js'
import { emailService } from '../services/emailService.js'

const LINEAR_OPEN_ROLES = [
  {
    id: 'job-1',
    title: 'Product Design Intern',
    company: 'Linear',
    recruiterId: 'usr_recruiter_meera',
    type: 'Internship',
    location: 'Bengaluru · Hybrid',
    arrangement: 'Hybrid',
    closesOn: '02 Nov 2026',
    status: 'Active',
    applicantsCount: 84,
    shortlistedCount: 12,
    stipend: '₹30,000 / month',
  },
  {
    id: 'job-17',
    title: 'Frontend Engineer',
    company: 'Linear',
    recruiterId: 'usr_recruiter_meera',
    type: 'Full-time',
    location: 'Remote · India',
    arrangement: 'Remote',
    closesOn: '10 Nov 2026',
    status: 'Active',
    applicantsCount: 126,
    shortlistedCount: 18,
    stipend: '₹14–22 LPA',
  },
  {
    id: 'job-18',
    title: 'Design Systems Intern',
    company: 'Linear',
    recruiterId: 'usr_recruiter_meera',
    type: 'Internship',
    location: 'Bengaluru · On-site',
    arrangement: 'On-site',
    closesOn: '30 Oct 2026',
    status: 'Active',
    applicantsCount: 48,
    shortlistedCount: 6,
    stipend: '₹35,000 / month',
  },
  {
    id: 'job-19',
    title: 'Senior Product Designer',
    company: 'Linear',
    recruiterId: 'usr_recruiter_meera',
    type: 'Full-time',
    location: 'Remote · India',
    arrangement: 'Remote',
    closesOn: '15 Nov 2026',
    status: 'Active',
    applicantsCount: 36,
    shortlistedCount: 5,
    stipend: '₹24–36 LPA',
  },
  {
    id: 'job-20',
    title: 'DevOps / Platform Engineer',
    company: 'Linear',
    recruiterId: 'usr_recruiter_meera',
    type: 'Full-time',
    location: 'Bengaluru · Hybrid',
    arrangement: 'Hybrid',
    closesOn: '20 Nov 2026',
    status: 'Active',
    applicantsCount: 28,
    shortlistedCount: 4,
    stipend: '₹18–28 LPA',
  },
  {
    id: 'job-21',
    title: 'Product Operations Specialist',
    company: 'Linear',
    recruiterId: 'usr_recruiter_meera',
    type: 'Full-time',
    location: 'Bengaluru · Hybrid',
    arrangement: 'Hybrid',
    closesOn: '25 Nov 2026',
    status: 'Active',
    applicantsCount: 20,
    shortlistedCount: 3,
    stipend: '₹12–16 LPA',
  },
]

const LINEAR_APPLICATIONS = [
  {
    id: 'app-rec-1',
    candidateId: 'cand-1',
    candidateName: 'Nisha Khanna',
    initials: 'NK',
    email: 'nisha.khanna@nid.ac.in',
    college: 'NID Ahmedabad · B.Des',
    graduationYear: 2026,
    location: 'Bengaluru, India',
    roleApplied: 'Product Design Intern',
    jobId: 'job-1',
    appliedDate: '24 Oct 2026',
    matchScore: 96,
    stage: 'interview',
    stageLabel: 'Interview',
    interviewTime: '10:30 AM',
    interviewDate: 'Today',
    meetingUrl: 'https://meet.google.com/sb-linear-nisha',
    skills: ['Figma', 'UI design', 'Prototyping', 'User research'],
    resumeUrl: 'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/cand-1/Nisha_Khanna_Design_CV.pdf',
  },
  {
    id: 'app-rec-2',
    candidateId: 'cand-2',
    candidateName: 'Arjun Verma',
    initials: 'AV',
    email: 'arjun.verma@iitd.ac.in',
    college: 'IIT Delhi · B.Tech CS',
    graduationYear: 2026,
    location: 'New Delhi / Remote',
    roleApplied: 'Frontend Engineer',
    jobId: 'job-17',
    appliedDate: '22 Oct 2026',
    matchScore: 95,
    stage: 'interview',
    stageLabel: 'Interview',
    interviewTime: '2:00 PM',
    interviewDate: 'Today',
    meetingUrl: 'https://meet.google.com/sb-linear-arjun',
    skills: ['React', 'TypeScript', 'Tailwind CSS', 'Next.js'],
    resumeUrl: 'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/cand-2/Arjun_Verma_Resume.pdf',
  },
  {
    id: 'app-rec-3',
    candidateId: 'cand-3',
    candidateName: 'Rohan Mehta',
    initials: 'RM',
    email: 'rohan.mehta@iitg.ac.in',
    college: 'IIT Guwahati · B.Des',
    graduationYear: 2026,
    location: 'Guwahati, India',
    roleApplied: 'Product Design Intern',
    jobId: 'job-1',
    appliedDate: '21 Oct 2026',
    matchScore: 94,
    stage: 'shortlisted',
    stageLabel: 'Shortlisted',
    skills: ['Figma', 'Interaction Design', 'Wireframing'],
    resumeUrl: 'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/cand-3/Rohan_Mehta_Portfolio.pdf',
  },
  {
    id: 'app-rec-4',
    candidateId: 'cand-4',
    candidateName: 'Ishita Patel',
    initials: 'IP',
    email: 'ishita.patel@srishti.ac.in',
    college: 'Srishti Manipal · B.Des',
    graduationYear: 2027,
    location: 'Bengaluru, India',
    roleApplied: 'Design Systems Intern',
    jobId: 'job-18',
    appliedDate: '20 Oct 2026',
    matchScore: 92,
    stage: 'shortlisted',
    stageLabel: 'Shortlisted',
    skills: ['Design Systems', 'Figma Tokens', 'Prototyping'],
    resumeUrl: 'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/cand-4/Ishita_Patel_CV.pdf',
  },
  {
    id: 'app-rec-5',
    candidateId: 'cand-5',
    candidateName: 'Aditi Sharma',
    initials: 'AS',
    email: 'aditi.sharma@nift.ac.in',
    college: 'NIFT Bengaluru · B.Des 2027',
    graduationYear: 2027,
    location: 'Bengaluru, India',
    roleApplied: 'Product Design Intern',
    jobId: 'job-1',
    appliedDate: '18 Oct 2026',
    matchScore: 98,
    stage: 'shortlisted',
    stageLabel: 'Shortlisted',
    skills: ['Figma', 'UI design', 'Prototyping', 'Design systems'],
    resumeUrl: 'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/cand-5/Aditi_Sharma_Resume.pdf',
  },
  {
    id: 'app-rec-6',
    candidateId: 'cand-6',
    candidateName: 'Kabir Sen',
    initials: 'KS',
    email: 'kabir.sen@pilani.bits-pilani.ac.in',
    college: 'BITS Pilani · CS',
    graduationYear: 2026,
    location: 'Pilani / Bengaluru',
    roleApplied: 'Frontend Engineer',
    jobId: 'job-17',
    appliedDate: '25 Oct 2026',
    matchScore: 91,
    stage: 'screening',
    stageLabel: 'Resume Screening',
    skills: ['React', 'JavaScript', 'CSS'],
    resumeUrl: 'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/cand-6/Kabir_Sen_Resume.pdf',
  },
  {
    id: 'app-rec-7',
    candidateId: 'cand-7',
    candidateName: 'Devika Nair',
    initials: 'DN',
    email: 'devika.nair@dtu.ac.in',
    college: 'DTU Delhi · Software Eng',
    graduationYear: 2026,
    location: 'New Delhi, India',
    roleApplied: 'Frontend Engineer',
    jobId: 'job-17',
    appliedDate: '26 Oct 2026',
    matchScore: 89,
    stage: 'screening',
    stageLabel: 'Resume Screening',
    skills: ['Vue.js', 'React', 'JavaScript'],
    resumeUrl: 'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/cand-7/Devika_Nair_Resume.pdf',
  },
  {
    id: 'app-rec-8',
    candidateId: 'cand-8',
    candidateName: 'Aditya Rao',
    initials: 'AR',
    email: 'aditya.rao@iiit.ac.in',
    college: 'IIIT Hyderabad · B.Tech CS',
    graduationYear: 2025,
    location: 'Hyderabad, India',
    roleApplied: 'Product Operations Specialist',
    jobId: 'job-21',
    appliedDate: '15 Oct 2026',
    matchScore: 90,
    stage: 'offer',
    stageLabel: 'Offer Extended',
    skills: ['Operations', 'SQL', 'Project Management'],
    resumeUrl: 'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/cand-8/Aditya_Rao_CV.pdf',
  },
]

const LINEAR_APPLICATION_TRENDS = [
  { date: '01 Oct', current: 22, previous: 14 },
  { date: '04 Oct', current: 34, previous: 20 },
  { date: '07 Oct', current: 28, previous: 18 },
  { date: '10 Oct', current: 46, previous: 30 },
  { date: '13 Oct', current: 40, previous: 26 },
  { date: '16 Oct', current: 58, previous: 38 },
  { date: '19 Oct', current: 65, prev: 42, previous: 42 },
  { date: '22 Oct', current: 72, previous: 48 },
]

function getInitialData() {
  return {
    jobs: {
      usr_recruiter_meera: LINEAR_OPEN_ROLES,
    },
    applications: {
      usr_recruiter_meera: LINEAR_APPLICATIONS,
    },
    trends: {
      usr_recruiter_meera: LINEAR_APPLICATION_TRENDS,
    },
    companyProfiles: {
      usr_recruiter_meera: {
        companyName: 'Linear',
        website: 'https://linear.app',
        headquarters: 'San Francisco, USA',
        companySize: '51–200 employees',
        description: "Linear is the issue tracking tool you'll enjoy using. We are building a better way to plan and build products, powering high-caliber design and engineering teams worldwide.",
        industry: 'Software Development',
        logo: 'L',
        initials: 'L',
        leadRecruiter: 'Meera Kapoor',
        workEmail: 'meera@linear.app',
        isVerified: true,
      },
    },
  }
}

let memoryRecruiterData = null

function getMemoryData() {
  if (!memoryRecruiterData) {
    memoryRecruiterData = getInitialData()
  }
  if (!memoryRecruiterData.companyProfiles) memoryRecruiterData.companyProfiles = {}
  if (!memoryRecruiterData.jobs) memoryRecruiterData.jobs = {}
  if (!memoryRecruiterData.applications) memoryRecruiterData.applications = {}
  if (!memoryRecruiterData.trends) memoryRecruiterData.trends = {}
  return memoryRecruiterData
}

function mapApplicationDocToCandidate(doc) {
  if (!doc) return null
  const stage = normalizeApplicationStatus(doc.status || doc.stage) || APPLICATION_STATUS.APPLIED
  const stageLabel = getApplicationStatusLabel(stage)
  const candidateName = doc.candidateName || doc.studentName || 'Candidate'
  const initials =
    doc.initials ||
    candidateName
      .split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase()

  const appliedDate =
    doc.appliedDate ||
    (doc.appliedAt
      ? new Date(doc.appliedAt).toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'Recent')

  return {
    id: doc.id || (doc._id ? doc._id.toString() : ''),
    studentId: doc.studentId || doc.candidateId || null,
    candidateId: doc.candidateId || doc.studentId || null,
    recruiterId: doc.recruiterId || null,
    jobId: doc.jobId,
    candidateName,
    initials,
    email: doc.email || doc.studentEmail || 'candidate@university.edu',
    phone: doc.phone || doc.studentPhone || '+91 98765 43210',
    roleApplied: doc.roleApplied || doc.jobTitle || '',
    company: doc.company || '',
    appliedDate,
    stage,
    status: stage,
    currentStageId: doc.currentStageId || stage,
    stageLabel,
    rejectionReason: doc.rejectionReason || null,
    hiredAt: doc.hiredAt || null,
    offerDetails: doc.offerDetails || null,
    stageHistory: Array.isArray(doc.stageHistory) ? doc.stageHistory : [],
    headline: doc.headline || `${doc.roleApplied || doc.jobTitle || 'Role'} Candidate`,
    college: doc.college || 'Engineering & Design Institute',
    graduationYear: doc.graduationYear || 2026,
    experience: doc.experience || 'Entry level (0–1 years)',
    location: doc.location || 'Bengaluru, India',
    matchScore: doc.matchScore || 92,
    skills: Array.isArray(doc.skills) && doc.skills.length > 0 ? doc.skills : ['Figma', 'UI design', 'Prototyping'],
    resumeUrl:
      doc.resumeUrl ||
      'https://res.cloudinary.com/skillbridge/raw/upload/v1730485920/resumes/default_resume.pdf',
    resumeName: doc.resumeName || `${candidateName.replace(/\s+/g, '_')}_Resume.pdf`,
    notes: Array.isArray(doc.notes)
      ? doc.notes.map((n) => ({
          id: n.id,
          text: n.text || n.content || '',
          author: n.author || n.authorName || 'Recruiter',
          createdAt: n.createdAt,
        }))
      : [],
    statusHistory:
      Array.isArray(doc.statusHistory) && doc.statusHistory.length > 0
        ? doc.statusHistory
        : Array.isArray(doc.timeline) && doc.timeline.length > 0
          ? doc.timeline.map((t) => ({
              stage: normalizeApplicationStatus(t.status) || stage,
              stageLabel: t.status,
              changedAt: t.date,
              changedBy: 'System',
              note: t.note,
            }))
          : [
              {
                stage: APPLICATION_STATUS.APPLIED,
                stageLabel: 'Applied',
                changedAt: appliedDate,
                changedBy: 'Candidate (Self)',
                note: 'Application submitted with verified credentials.',
              },
            ],
    interview: doc.interview || null,
    interviewDate: doc.interviewDate || doc.interview?.date || doc.interview?.interviewDate || null,
    interviewTime: doc.interviewTime || doc.interview?.time || doc.interview?.interviewTime || null,
    meetingUrl: doc.meetingUrl || doc.interview?.link || doc.interview?.meetingUrl || null,
  }
}

export const recruiterStore = {
  /**
   * Get authenticated recruiter's company profile
   */
  async getCompanyProfile(recruiterId) {
    assertProductionDatabase()
    if (!recruiterId) return null

    if (isDatabaseConnected()) {
      let doc = await RecruiterProfile.findOne({ userId: recruiterId }).lean()
      if (doc) return doc

      const user = await userStore.findById(recruiterId)
      const companyName = (user?.companyName || 'My Company').trim()
      const initials = companyName ? companyName[0].toUpperCase() : 'C'

      const created = await RecruiterProfile.create({
        userId: recruiterId,
        companyName,
        website: '',
        headquarters: '',
        companySize: '',
        description: '',
        industry: 'Technology',
        logo: initials,
        initials,
        leadRecruiter: user?.fullName || 'Recruiter',
        workEmail: user?.email || '',
        isVerified: Boolean(user?.isVerified),
      })
      return created.toObject()
    }

    const data = getMemoryData()
    if (data.companyProfiles[recruiterId]) {
      return data.companyProfiles[recruiterId]
    }

    const user = await userStore.findById(recruiterId)
    const companyName = (user?.companyName || 'My Company').trim()
    const initials = companyName ? companyName[0].toUpperCase() : 'C'

    const newProfile = {
      userId: recruiterId,
      companyName,
      website: '',
      headquarters: '',
      companySize: '',
      description: '',
      industry: 'Technology',
      logo: initials,
      initials,
      leadRecruiter: user?.fullName || 'Recruiter',
      workEmail: user?.email || '',
      isVerified: Boolean(user?.isVerified),
      createdAt: new Date().toISOString(),
    }

    data.companyProfiles[recruiterId] = newProfile
    return newProfile
  },

  /**
   * Update authenticated recruiter's company profile with authorization and persistence
   */
  async updateCompanyProfile(recruiterId, updates = {}) {
    assertProductionDatabase()
    if (!recruiterId) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED')
    }

    const current = await this.getCompanyProfile(recruiterId)
    const companyName = (updates.companyName !== undefined ? updates.companyName : current.companyName).trim()
    const initials = companyName ? companyName[0].toUpperCase() : current.initials || 'C'

    const updatedFields = {
      companyName,
      website: updates.website !== undefined ? updates.website.trim() : current.website,
      headquarters: updates.headquarters !== undefined ? updates.headquarters.trim() : current.headquarters,
      companySize: updates.companySize !== undefined ? updates.companySize.trim() : current.companySize,
      description: updates.description !== undefined ? updates.description.trim() : current.description,
      industry: updates.industry !== undefined ? updates.industry.trim() : current.industry || 'Technology',
      logo: initials,
      initials,
      leadRecruiter: updates.leadRecruiter !== undefined ? updates.leadRecruiter.trim() : current.leadRecruiter,
      workEmail: updates.workEmail !== undefined ? updates.workEmail.trim() : current.workEmail,
    }

    let result = null
    if (isDatabaseConnected()) {
      result = await RecruiterProfile.findOneAndUpdate(
        { userId: recruiterId },
        { $set: { ...updatedFields, userId: recruiterId } },
        { upsert: true, new: true }
      ).lean()
    } else {
      const data = getMemoryData()
      result = {
        ...current,
        ...updates,
        ...updatedFields,
        updatedAt: new Date().toISOString(),
      }
      data.companyProfiles[recruiterId] = result
    }

    // Sync updated companyName to user record in userStore
    try {
      if (companyName && companyName !== current.companyName) {
        await userStore.updateUser(recruiterId, { companyName })
      }
    } catch (e) {
      console.warn('Could not sync companyName to userStore:', e.message)
    }

    return result
  },

  /**
   * Get all jobs owned strictly by the recruiter with optional search, status filter, and pagination
   */
  async getRecruiterJobs(recruiterId, { search = '', status = 'all', page = 1, limit = 10, includeArchived = false } = {}) {
    assertProductionDatabase()

    let jobs = []
    if (isDatabaseConnected()) {
      const filter = includeArchived
        ? { recruiterId }
        : { recruiterId, isArchived: { $ne: true }, deletedAt: null }
      jobs = await Job.find(filter)
        .select(RECRUITER_JOB_PROJECTION)
        .sort({ createdAt: -1 })
        .lean()
    } else {
      const data = getMemoryData()
      jobs = data.jobs[recruiterId] ? [...data.jobs[recruiterId]] : []
      if (jobs.length === 0) {
        const allJobs = await jobStore.getAllJobs({ includeArchived })
        jobs = allJobs.filter((j) => j.recruiterId === recruiterId)
      }
      if (!includeArchived) {
        jobs = jobs.filter((j) => !j.isArchived && !j.deletedAt)
      }
    }

    const counts = {
      all: jobs.length,
      active: jobs.filter((j) => (j.status || 'Active').toLowerCase() === 'active').length,
      draft: jobs.filter((j) => (j.status || '').toLowerCase() === 'draft').length,
      closed: jobs.filter((j) => (j.status || '').toLowerCase() === 'closed').length,
    }

    if (status && status !== 'all') {
      const s = status.toLowerCase()
      jobs = jobs.filter((j) => (j.status || 'Active').toLowerCase() === s)
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase()
      jobs = jobs.filter(
        (j) =>
          (j.title || '').toLowerCase().includes(q) ||
          (j.location || '').toLowerCase().includes(q) ||
          (j.skills && j.skills.some((sk) => sk.toLowerCase().includes(q)))
      )
    }

    const { page: pageNum, limit: limitNum, skip: startIndex } = parsePagination({
      page,
      limit,
      defaultLimit: 10,
    })
    const total = jobs.length
    const paginated = jobs.slice(startIndex, startIndex + limitNum)

    return {
      jobs: paginated,
      pagination: buildPaginationMeta({ page: pageNum, limit: limitNum, total }),
      counts,
    }
  },

  /**
   * Get single recruiter job by ID with ownership verification and candidate application stats
   */
  async getRecruiterJobById(recruiterId, jobId) {
    assertProductionDatabase()

    let job = null
    if (isDatabaseConnected()) {
      const doc = await Job.findOne({ id: jobId }).lean()
      if (!doc) {
        throw new AppError(`Job listing '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
      if (doc.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You do not have permission to view or manage another recruiter’s job listing.',
          403,
          'FORBIDDEN'
        )
      }
      job = doc
    } else {
      const data = getMemoryData()
      const jobs = data.jobs[recruiterId] || []
      job = jobs.find((j) => j.id === jobId)
      if (!job) {
        const allJobs = await jobStore.getAllJobs()
        const otherJob = allJobs.find((j) => j.id === jobId)
        if (otherJob && otherJob.recruiterId && otherJob.recruiterId !== recruiterId) {
          throw new AppError(
            'Access denied. You do not have permission to view or manage another recruiter’s job listing.',
            403,
            'FORBIDDEN'
          )
        }
        throw new AppError(`Job listing '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
    }

    const applications = await this.getRecruiterApplications(recruiterId, { jobId })

    return {
      ...job,
      job,
      applications,
      applicantsCount: applications.length || job.applicantsCount || 0,
      shortlistedCount:
        applications.filter((a) => a.stage === APPLICATION_STATUS.SHORTLISTED).length ||
        job.shortlistedCount ||
        0,
    }
  },

  /**
   * Post a new role by this recruiter (or save as Draft)
   */
  async createJob(recruiterId, jobData) {
    assertProductionDatabase()

    const user = await userStore.findById(recruiterId)
    const company = user?.companyName || jobData.company || 'Company'
    const status = jobData.status || (jobData.isDraft ? 'Draft' : 'Active')

    let formattedStipend = jobData.stipend
    if (!formattedStipend && jobData.salaryMin) {
      const min = Number(jobData.salaryMin).toLocaleString('en-IN')
      const max = jobData.salaryMax ? Number(jobData.salaryMax).toLocaleString('en-IN') : null
      const period = jobData.salaryPeriod === 'month' ? '/ month' : 'LPA'
      formattedStipend = max ? `₹${min}–${max} ${period}` : `₹${min} ${period}`
    }

    const newJob = {
      id: `job-${Date.now()}`,
      title: jobData.title,
      company,
      companySlug: company.toLowerCase().replace(/[^a-z0-9]/g, '-'),
      companyAbout: jobData.companyAbout || `${company} is an industry-leading product team.`,
      logo: company[0].toUpperCase(),
      location: jobData.location || 'Bengaluru · Hybrid',
      arrangement: jobData.arrangement || 'Hybrid',
      type: jobData.type || 'Full-time',
      duration: jobData.duration || (jobData.type === 'Internship' ? '6 months' : 'Permanent'),
      stipend: formattedStipend || 'Competitive',
      salaryMin: Number(jobData.salaryMin) || 0,
      minSalary: Number(jobData.salaryMin) || 0,
      salaryMax: Number(jobData.salaryMax) || 0,
      salaryPeriod: jobData.salaryPeriod || 'year',
      experience: jobData.experience || 'Entry level',
      deadline: jobData.deadline || '30 Nov 2026',
      postedDaysAgo: 'Just now',
      postedHoursAgo: 0,
      matchScore: 95,
      isVerified: true,
      recruiterId,
      headline: jobData.headline || jobData.title,
      description: jobData.description,
      responsibilities: Array.isArray(jobData.responsibilities)
        ? jobData.responsibilities
        : (jobData.responsibilities || '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
      qualifications: Array.isArray(jobData.qualifications)
        ? jobData.qualifications
        : (jobData.qualifications || '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
      requirements: Array.isArray(jobData.requirements)
        ? jobData.requirements
        : Array.isArray(jobData.qualifications)
          ? jobData.qualifications
          : [],
      skills: Array.isArray(jobData.skills)
        ? jobData.skills
        : (jobData.skills || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      perks: Array.isArray(jobData.perks)
        ? jobData.perks
        : ['Competitive compensation', 'Mentorship', 'Flexible schedule'],
      applicantsCount: 0,
      shortlistedCount: 0,
      closesOn: jobData.deadline || '30 Nov 2026',
      status,
      createdAt: new Date().toISOString(),
    }

    if (isDatabaseConnected()) {
      const created = await Job.create(newJob)
      return created.toObject()
    }

    const data = getMemoryData()
    if (!data.jobs[recruiterId]) {
      data.jobs[recruiterId] = []
    }
    data.jobs[recruiterId].unshift(newJob)
    await jobStore.upsertJob(newJob)
    return newJob
  },

  /**
   * Update an existing job owned by the recruiter
   */
  async updateJob(recruiterId, jobId, updates) {
    assertProductionDatabase()

    if (isDatabaseConnected()) {
      const existing = await Job.findOne({ id: jobId })
      if (!existing) {
        throw new AppError(`Job listing '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
      if (existing.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You are not authorized to edit another recruiter’s job listing.',
          403,
          'FORBIDDEN'
        )
      }

      const normalizedUpdates = {
        ...updates,
        skills: Array.isArray(updates.skills)
          ? updates.skills
          : updates.skills !== undefined
            ? (updates.skills || '').split(',').map((s) => s.trim()).filter(Boolean)
            : existing.skills,
      }
      if (updates.salaryMin !== undefined) {
        normalizedUpdates.minSalary = Number(updates.salaryMin) || 0
      }

      const updated = await Job.findOneAndUpdate(
        { id: jobId, recruiterId },
        { $set: normalizedUpdates },
        { new: true }
      ).lean()
      return updated
    }

    const data = getMemoryData()
    if (!data.jobs[recruiterId]) {
      data.jobs[recruiterId] = []
    }

    const index = data.jobs[recruiterId].findIndex((j) => j.id === jobId)
    if (index === -1) {
      const allJobs = await jobStore.getAllJobs()
      const otherJob = allJobs.find((j) => j.id === jobId)
      if (otherJob && otherJob.recruiterId && otherJob.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You are not authorized to edit another recruiter’s job listing.',
          403,
          'FORBIDDEN'
        )
      }
      throw new AppError(`Job listing '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
    }

    const current = data.jobs[recruiterId][index]
    const updated = {
      ...current,
      ...updates,
      skills: Array.isArray(updates.skills)
        ? updates.skills
        : updates.skills !== undefined
          ? (updates.skills || '').split(',').map((s) => s.trim()).filter(Boolean)
          : current.skills,
      responsibilities: Array.isArray(updates.responsibilities)
        ? updates.responsibilities
        : updates.responsibilities !== undefined
          ? (updates.responsibilities || '').split('\n').map((s) => s.trim()).filter(Boolean)
          : current.responsibilities,
      qualifications: Array.isArray(updates.qualifications)
        ? updates.qualifications
        : updates.qualifications !== undefined
          ? (updates.qualifications || '').split('\n').map((s) => s.trim()).filter(Boolean)
          : current.qualifications,
      updatedAt: new Date().toISOString(),
    }

    data.jobs[recruiterId][index] = updated
    await jobStore.upsertJob(updated)
    return updated
  },

  async publishJob(recruiterId, jobId) {
    return this.updateJob(recruiterId, jobId, { status: 'Active' })
  },

  async closeJob(recruiterId, jobId) {
    return this.updateJob(recruiterId, jobId, { status: 'Closed' })
  },

  async deleteJob(recruiterId, jobId) {
    assertProductionDatabase()

    if (isDatabaseConnected()) {
      const existing = await Job.findOne({ id: jobId }).lean()
      if (!existing) {
        throw new AppError(`Job listing '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
      if (existing.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You are not authorized to delete another recruiter’s job listing.',
          403,
          'FORBIDDEN'
        )
      }
      const hasApplications = (await Application.countDocuments({ jobId })) > 0
      if (hasApplications) {
        // Soft-archive job to preserve historical candidate application references
        await Job.updateOne(
          { id: jobId, recruiterId },
          { $set: { isArchived: true, deletedAt: new Date(), status: 'Closed' } }
        )
        return {
          success: true,
          archived: true,
          message: `Job '${existing.title}' has been archived to preserve historical applications.`,
        }
      }

      await Job.deleteOne({ id: jobId, recruiterId })
      return {
        success: true,
        archived: false,
        message: `Job '${existing.title}' was successfully deleted.`,
      }
    }

    const data = getMemoryData()
    if (!data.jobs[recruiterId]) {
      data.jobs[recruiterId] = []
    }

    const index = data.jobs[recruiterId].findIndex((j) => j.id === jobId)
    if (index === -1) {
      const allJobs = await jobStore.getAllJobs()
      const otherJob = allJobs.find((j) => j.id === jobId)
      if (otherJob && otherJob.recruiterId && otherJob.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You are not authorized to delete another recruiter’s job listing.',
          403,
          'FORBIDDEN'
        )
      }
      throw new AppError(`Job listing '${jobId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
    }

    const deleted = data.jobs[recruiterId].splice(index, 1)[0]
    await jobStore.removeJobById(jobId)

    return {
      success: true,
      message: `Job '${deleted.title}' was successfully deleted.`,
    }
  },

  _normalizeCandidate(app) {
    return mapApplicationDocToCandidate(app)
  },

  async _verifyCandidateOwnership(data, recruiterId, applicationId) {
    if (!data.applications[recruiterId]) {
      data.applications[recruiterId] = []
    }

    const app = data.applications[recruiterId].find((a) => a.id === applicationId)
    if (app) return app

    const allRecApps = await this.getRecruiterApplications(recruiterId)
    const matched = allRecApps.find((a) => a.id === applicationId)
    if (matched) {
      data.applications[recruiterId].unshift(matched)
      return matched
    }

    for (const [otherId, otherApps] of Object.entries(data.applications)) {
      if (otherId !== recruiterId && Array.isArray(otherApps) && otherApps.some((a) => a.id === applicationId)) {
        throw new AppError(
          'Access denied. You do not have permission to view or manage another recruiter’s candidate application.',
          403,
          'FORBIDDEN'
        )
      }
    }

    throw new AppError(`Candidate application '${applicationId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
  },

  async recordApplication(recruiterId, candidate) {
    if (!recruiterId || !candidate) return
    if (isDatabaseConnected()) {
      await Job.updateOne({ id: candidate.jobId }, { $inc: { applicantsCount: 1 } })
      return
    }

    const data = getMemoryData()
    if (!data.applications[recruiterId]) {
      data.applications[recruiterId] = []
    }
    const exists = data.applications[recruiterId].some(
      (a) =>
        a.id === candidate.id ||
        (a.studentId && candidate.studentId && a.studentId === candidate.studentId && a.jobId === candidate.jobId)
    )
    if (!exists) {
      data.applications[recruiterId].unshift(candidate)
      if (data.jobs[recruiterId]) {
        const targetJob = data.jobs[recruiterId].find((j) => j.id === candidate.jobId)
        if (targetJob) {
          targetJob.applicantsCount = (targetJob.applicantsCount || 0) + 1
        }
      }
    }
  },

  async removeStudentApplications(studentId, email = null) {
    if (isDatabaseConnected()) return
    const data = getMemoryData()
    for (const recId of Object.keys(data.applications || {})) {
      if (Array.isArray(data.applications[recId])) {
        data.applications[recId] = data.applications[recId].filter((cand) => {
          const isMatch =
            cand.candidateId === studentId ||
            cand.studentId === studentId ||
            cand.userId === studentId ||
            (email && cand.email && cand.email.toLowerCase() === email.toLowerCase())
          return !isMatch
        })
      }
    }
  },

  async getRecruiterApplications(recruiterId, { jobId, stage, search } = {}) {
    assertProductionDatabase()

    let apps = []
    if (isDatabaseConnected()) {
      const query = { recruiterId }
      if (jobId && jobId !== 'all') query.jobId = jobId
      const docs = await Application.find(query)
        .select(RECRUITER_CANDIDATE_PROJECTION)
        .sort({ appliedAt: -1, createdAt: -1 })
        .lean()
      apps = docs.map(mapApplicationDocToCandidate)
    } else {
      const data = getMemoryData()
      apps = data.applications[recruiterId] ? [...data.applications[recruiterId]] : []

      // Cross-reference in-memory student applications for jobs owned by this recruiter
      const studentMem = studentStore.readData()
      const myJobsRes = await this.getRecruiterJobs(recruiterId, { limit: 1000 })
      const myJobIds = new Set((myJobsRes.jobs || []).map((j) => j.id))

      if (myJobIds.size > 0 && studentMem.applications) {
        for (const [stId, stApps] of Object.entries(studentMem.applications)) {
          if (Array.isArray(stApps)) {
            for (const stApp of stApps) {
              if (myJobIds.has(stApp.jobId)) {
                const alreadyPresent = apps.some(
                  (a) => a.id === stApp.id || (a.studentId === stId && a.jobId === stApp.jobId)
                )
                if (!alreadyPresent) {
                  const stProfile = studentMem.profiles?.[stId] || {}
                  const user = await userStore.findById(stId)
                  apps.unshift({
                    id: stApp.id,
                    studentId: stId,
                    candidateId: stId,
                    candidateName: user?.fullName || stProfile.fullName || 'Candidate',
                    roleApplied: stApp.role,
                    jobId: stApp.jobId,
                    appliedDate: stApp.appliedOn,
                    stage: normalizeApplicationStatus(stApp.status) || APPLICATION_STATUS.APPLIED,
                    stageLabel: stApp.statusLabel || getApplicationStatusLabel(stApp.status),
                    matchScore: stApp.matchScore || 90,
                    resumeName: stApp.resumeName || 'Resume.pdf',
                    statusHistory: stApp.history || [],
                    college: stProfile.college || 'Engineering Institute',
                    skills: stProfile.skills?.map((s) => (typeof s === 'string' ? s : s.name)) || [],
                  })
                }
              }
            }
          }
        }
      }

      if (jobId && jobId !== 'all') {
        apps = apps.filter((a) => a.jobId === jobId)
      }
      apps = apps.map((a) => this._normalizeCandidate(a))
    }

    if (stage && stage !== 'all') {
      const canonicalStage = normalizeApplicationStatus(stage)
      apps = canonicalStage ? apps.filter((a) => a.stage === canonicalStage) : []
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase()
      apps = apps.filter(
        (a) =>
          (a.candidateName && a.candidateName.toLowerCase().includes(q)) ||
          (a.roleApplied && a.roleApplied.toLowerCase().includes(q)) ||
          (a.college && a.college.toLowerCase().includes(q)) ||
          (a.skills && a.skills.some((s) => (typeof s === 'string' ? s : s.name).toLowerCase().includes(q)))
      )
    }

    return apps
  },

  async getCandidateById(recruiterId, applicationId) {
    assertProductionDatabase()

    if (isDatabaseConnected()) {
      const doc = await Application.findOne({ id: applicationId }).lean()
      if (!doc) {
        throw new AppError(`Candidate application '${applicationId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
      if (doc.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You do not have permission to view or manage another recruiter’s candidate application.',
          403,
          'FORBIDDEN'
        )
      }
      return mapApplicationDocToCandidate(doc)
    }

    const data = getMemoryData()
    const app = await this._verifyCandidateOwnership(data, recruiterId, applicationId)
    return this._normalizeCandidate(app)
  },

  async getDashboard(recruiterId) {
    assertProductionDatabase()

    const [profile, userRecord, jobsResponse, recruiterApps] = await Promise.all([
      this.getCompanyProfile(recruiterId),
      userStore.findById(recruiterId),
      this.getRecruiterJobs(recruiterId, { limit: 100 }),
      this.getRecruiterApplications(recruiterId),
    ])

    const user = userRecord || {
      fullName: 'Recruiter',
      companyName: profile?.companyName || 'Company',
      initials: 'RC',
    }
    const companyName = profile?.companyName || user.companyName || 'Company'
    const recruiterJobs = jobsResponse.jobs || []
    const userTrends = isDatabaseConnected() ? null : getMemoryData().trends[recruiterId]

    const totalApplicantsCount =
      recruiterApps.length > 0
        ? recruiterApps.length
        : recruiterJobs.reduce((sum, job) => sum + (job.applicantsCount || 0), 0)

    const shortlistedApps = recruiterApps.filter((a) => a.stage === APPLICATION_STATUS.SHORTLISTED)
    const shortlistedCount =
      recruiterApps.length > 0
        ? shortlistedApps.length
        : recruiterJobs.reduce((sum, job) => sum + (job.shortlistedCount || 0), 0)

    const openRolesCount = recruiterJobs.filter(
      (j) => (j.status || 'Active').toLowerCase() !== 'closed'
    ).length
    const interviewApps = recruiterApps.filter((a) => a.stage === APPLICATION_STATUS.INTERVIEW)
    const interviewsCount = interviewApps.length
    const inReviewCount = recruiterApps.filter(
      (a) => a.stage === APPLICATION_STATUS.SCREENING || a.stage === APPLICATION_STATUS.APPLIED
    ).length
    const offerCount = recruiterApps.filter(
      (a) => a.stage === APPLICATION_STATUS.OFFER || a.stage === APPLICATION_STATUS.HIRED
    ).length

    const pipeline = {
      applied: totalApplicantsCount,
      inReview: inReviewCount,
      shortlisted: shortlistedCount,
      interview: interviewsCount,
      offer: offerCount,
    }

    const hour = new Date().getHours()
    let timeOfDay = 'morning'
    let emoji = '☼'
    if (hour >= 12 && hour < 17) {
      timeOfDay = 'afternoon'
      emoji = '☀'
    } else if (hour >= 17) {
      timeOfDay = 'evening'
      emoji = '☽'
    }

    const firstName = (user.fullName || 'Recruiter').split(' ')[0]
    const todaysInterviews = recruiterApps
      .filter((a) => a.stage === APPLICATION_STATUS.INTERVIEW && a.interviewTime)
      .slice(0, 3)

    return {
      recruiter: {
        id: recruiterId,
        fullName: user.fullName || 'Recruiter',
        firstName,
        companyName,
        initials: user.initials || 'RC',
        email: user.email,
        role: 'Recruiter',
      },
      greeting: 'Great teams start with potential.',
      subGreeting: `Welcome back, ${firstName}. Here’s your hiring snapshot at ${companyName}.`,
      timeOfDayGreeting: `Good ${timeOfDay}, ${firstName} ${emoji}`,
      stats: {
        openRoles: {
          value: openRolesCount,
          subtitle:
            openRolesCount > 0
              ? `${openRolesCount} active role${openRolesCount === 1 ? '' : 's'}`
              : 'No active roles',
          label: 'Open roles',
        },
        totalApplicants: {
          value: totalApplicantsCount,
          trend: totalApplicantsCount > 0 ? 'Live applicant count' : 'No applicants yet',
          trendDirection: 'up',
          label: 'Total applicants',
        },
        shortlisted: {
          value: shortlistedCount,
          subtitle:
            shortlistedCount > 0
              ? `${shortlistedCount} candidate${shortlistedCount === 1 ? '' : 's'} shortlisted`
              : '0 shortlisted',
          label: 'Shortlisted',
        },
        interviewsThisWeek: {
          value: interviewsCount,
          subtitle: interviewsCount > 0 ? `${interviewsCount} scheduled` : 'No upcoming interviews',
          label: 'Interviews this week',
        },
      },
      applicationTrends: {
        month: 'October 2026',
        comparisonText:
          totalApplicantsCount > 0
            ? `${totalApplicantsCount} application${totalApplicantsCount === 1 ? '' : 's'} recorded`
            : 'No applications recorded yet',
        data: totalApplicantsCount > 0 ? userTrends || LINEAR_APPLICATION_TRENDS : [],
      },
      candidatePipeline: pipeline,
      openRoles: recruiterJobs.slice(0, 5),
      recentApplications: recruiterApps.slice(0, 6),
      todaysInterviews,
      quickInsights: {
        title: totalApplicantsCount > 0 ? 'Review your incoming candidate pool.' : 'Post your roles to start hiring.',
        description:
          totalApplicantsCount > 0
            ? `${totalApplicantsCount} candidate applications received. Prompt review improves candidate engagement.`
            : 'Once you post an open position, matching candidates will appear here.',
        actionLabel: totalApplicantsCount > 0 ? 'Review candidates' : 'Post a role',
        actionHref: totalApplicantsCount > 0 ? '/recruiter/candidates' : '/recruiter/jobs/create',
      },
    }
  },

  async updateCandidateStage(recruiterId, applicationId, newStage, note = '', authorName = 'Recruiter') {
    assertProductionDatabase()

    const canonicalStage = normalizeApplicationStatus(newStage)
    if (!canonicalStage) {
      throw new AppError(`Invalid candidate stage '${newStage}'.`, 400, 'INVALID_APPLICATION_STATUS')
    }
    const stageLabel = getApplicationStatusLabel(canonicalStage)

    const now = new Date()
    const timestamp =
      now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ', ' +
      now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })

    const defaultNotes = {
      [APPLICATION_STATUS.SHORTLISTED]: 'Candidate has been moved to shortlist based on role qualifications.',
      [APPLICATION_STATUS.REJECTED]: 'Application declined after evaluation.',
      [APPLICATION_STATUS.INTERVIEW]: 'Interview round scheduled.',
      [APPLICATION_STATUS.OFFER]: 'Offer extended to candidate.',
      [APPLICATION_STATUS.HIRED]: 'Candidate hired for the role.',
      [APPLICATION_STATUS.SCREENING]: 'Application marked for resume screening.',
      [APPLICATION_STATUS.APPLIED]: 'Application status reset to Applied.',
    }
    const entryNote =
      note && note.trim() ? note.trim() : defaultNotes[canonicalStage] || `Status updated to ${stageLabel}`

    let normalizedResult = null
    if (isDatabaseConnected()) {
      normalizedResult = await runInTransaction(
        async (session) => {
          const doc = await Application.findOne({ id: applicationId }).session(session)
          if (!doc) {
            throw new AppError(`Candidate application '${applicationId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
          }
          if (doc.recruiterId !== recruiterId) {
            throw new AppError(
              'Access denied. You do not have permission to view or manage another recruiter’s candidate application.',
              403,
              'FORBIDDEN'
            )
          }

          const previousStage = normalizeApplicationStatus(doc.status)
          doc.status = canonicalStage
          doc.timeline.push({
            status: stageLabel,
            date: now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
            note: entryNote,
          })
          await doc.save({ session })

          // Prevent duplicate counter corruption on repeated identical stage submissions
          const enteringShortlist =
            previousStage !== APPLICATION_STATUS.SHORTLISTED &&
            canonicalStage === APPLICATION_STATUS.SHORTLISTED
          const leavingShortlist =
            previousStage === APPLICATION_STATUS.SHORTLISTED &&
            canonicalStage !== APPLICATION_STATUS.SHORTLISTED

          if (enteringShortlist || leavingShortlist) {
            const jobDoc = await Job.findOne({ id: doc.jobId }).session(session)
            if (jobDoc) {
              const delta = enteringShortlist ? 1 : -1
              jobDoc.shortlistedCount = Math.max(0, (jobDoc.shortlistedCount || 0) + delta)
              await jobDoc.save({ session })
            }
          }

          const mapped = mapApplicationDocToCandidate(doc.toObject())
          const candidateStudentId = mapped.studentId || mapped.candidateId
          const isShortlist = canonicalStage === APPLICATION_STATUS.SHORTLISTED

          if (candidateStudentId) {
            await notificationStore.createNotification({
              userId: candidateStudentId,
              type: isShortlist ? 'candidate_shortlisted' : 'status_change',
              title: isShortlist ? "You've Been Shortlisted! 🎉" : 'Application Status Updated',
              message: isShortlist
                ? `Congratulations! ${mapped.company || 'The recruiter'} shortlisted your profile for ${mapped.roleApplied || 'your application'}.`
                : `Your application for ${mapped.roleApplied || 'your application'} has moved to "${stageLabel}".`,
              link: '/student/applications',
              metadata: { applicationId, stage: canonicalStage },
              session,
            })
          }

          return mapped
        },
        { operationName: 'updateCandidateStage' }
      )
    } else {
      const data = getMemoryData()
      const app = await this._verifyCandidateOwnership(data, recruiterId, applicationId)
      app.stage = canonicalStage
      app.status = canonicalStage
      app.stageLabel = stageLabel
      if (!Array.isArray(app.statusHistory)) app.statusHistory = []
      app.statusHistory.push({
        stage: canonicalStage,
        stageLabel,
        changedAt: timestamp,
        changedBy: authorName,
        note: entryNote,
      })

      // Sync to in-memory student store
      const candidateStudentId = app.studentId || app.userId || app.candidateId
      if (candidateStudentId) {
        await studentStore
          .updateApplicationStage(candidateStudentId, applicationId, canonicalStage, entryNote, authorName)
          .catch(() => {})
      }

      normalizedResult = this._normalizeCandidate(app)
    }

    // Trigger notification & email for candidate
    try {
      const candidateStudentId = normalizedResult.studentId || normalizedResult.candidateId
      const roleName = normalizedResult.roleApplied || 'your application'
      const isShortlist = canonicalStage === APPLICATION_STATUS.SHORTLISTED

      if (candidateStudentId && !isDatabaseConnected()) {
        notificationStore.createNotification({
          userId: candidateStudentId,
          type: isShortlist ? 'candidate_shortlisted' : 'status_change',
          title: isShortlist ? "You've Been Shortlisted! 🎉" : 'Application Status Updated',
          message: isShortlist
            ? `Congratulations! ${normalizedResult.company || 'The recruiter'} shortlisted your profile for ${roleName}.`
            : `Your application for ${roleName} has moved to "${stageLabel}".`,
          link: '/student/applications',
          metadata: { applicationId, stage: canonicalStage },
        })
      }

      const studentUser = candidateStudentId ? await userStore.findById(candidateStudentId) : null
      const candidateEmail = normalizedResult.email || studentUser?.email || null

      emailService
        .sendStatusChangeEmail({
          candidateName: normalizedResult.candidateName || 'Candidate',
          email: candidateEmail,
          role: roleName,
          company: normalizedResult.company || 'SkillBridge Hiring Partner',
          newStage: canonicalStage,
          stageLabel,
          note,
          applicationId,
        })
        .catch((err) => console.warn('Could not dispatch status change email:', err.message))
    } catch (e) {
      console.error('Error triggering candidate status notification:', e)
    }

    return normalizedResult
  },

  async scheduleInterview(recruiterId, applicationId, interviewData, authorName = 'Recruiter') {
    assertProductionDatabase()

    const now = new Date()
    const timestamp =
      now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ', ' +
      now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })

    const meetingUrl =
      interviewData.meetingUrl && interviewData.meetingUrl.trim()
        ? interviewData.meetingUrl.trim()
        : `https://meet.google.com/sb-interview-${applicationId.toLowerCase()}`

    const interviewObj = {
      id: `int-${Date.now()}`,
      date: interviewData.interviewDate,
      time: interviewData.interviewTime,
      mode: (interviewData.interviewMode || 'video').toLowerCase().includes('phone')
        ? 'phone'
        : (interviewData.interviewMode || 'video').toLowerCase().includes('person')
          ? 'in-person'
          : 'video',
      link: meetingUrl,
      interviewDate: interviewData.interviewDate,
      interviewTime: interviewData.interviewTime,
      interviewMode: interviewData.interviewMode || 'Google Meet',
      meetingUrl,
      instructions: interviewData.instructions || '',
      scheduledAt: now.toISOString(),
      scheduledBy: authorName,
    }

    let isUpdate = false
    let normalizedResult = null

    if (isDatabaseConnected()) {
      const doc = await Application.findOne({ id: applicationId })
      if (!doc) {
        throw new AppError(`Candidate application '${applicationId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
      if (doc.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You do not have permission to view or manage another recruiter’s candidate application.',
          403,
          'FORBIDDEN'
        )
      }

      isUpdate = Boolean(doc.interview?.date)
      doc.interview = interviewObj
      doc.status = APPLICATION_STATUS.INTERVIEW
      doc.timeline.push({
        status: 'Interview Scheduled',
        date: now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        note: `Interview scheduled on ${interviewData.interviewDate} at ${interviewData.interviewTime} via ${interviewObj.interviewMode}.`,
      })
      await doc.save()
      normalizedResult = mapApplicationDocToCandidate(doc.toObject())
    } else {
      const data = getMemoryData()
      const app = await this._verifyCandidateOwnership(data, recruiterId, applicationId)
      isUpdate = Boolean(app.interviewDate)
      app.interview = interviewObj
      app.interviewDate = interviewData.interviewDate
      app.interviewTime = interviewData.interviewTime
      app.meetingUrl = meetingUrl
      app.stage = APPLICATION_STATUS.INTERVIEW
      app.stageLabel = getApplicationStatusLabel(APPLICATION_STATUS.INTERVIEW)

      if (!Array.isArray(app.statusHistory)) app.statusHistory = []
      app.statusHistory.push({
        stage: APPLICATION_STATUS.INTERVIEW,
        stageLabel: 'Interview Scheduled',
        changedAt: timestamp,
        changedBy: authorName,
        note: `Interview scheduled on ${interviewData.interviewDate} at ${interviewData.interviewTime} via ${interviewObj.interviewMode}. ${
          interviewData.instructions ? `Notes: ${interviewData.instructions}` : ''
        }`.trim(),
      })

      // Sync to in-memory student store
      const studentMem = studentStore.readData()
      const sId = app.studentId || app.candidateId
      const sApp = sId && studentMem.applications?.[sId]?.find((a) => a.id === applicationId || a.jobId === app.jobId)
      if (sApp) {
        sApp.status = APPLICATION_STATUS.INTERVIEW
        sApp.statusLabel = 'Interview Scheduled'
        sApp.latestUpdate = `Interview scheduled on ${interviewData.interviewDate} at ${interviewData.interviewTime}`
        sApp.interview = interviewObj
      }

      normalizedResult = this._normalizeCandidate(app)
    }

    // Trigger notification & email
    try {
      const candidateStudentId = normalizedResult.studentId || normalizedResult.candidateId
      const roleName = normalizedResult.roleApplied || 'your application'

      if (candidateStudentId) {
        notificationStore.createNotification({
          userId: candidateStudentId,
          type: isUpdate ? 'interview_updated' : 'interview_scheduled',
          title: isUpdate ? 'Interview Details Updated 📅' : 'Interview Scheduled 📅',
          message: `Interview scheduled for ${roleName} on ${interviewData.interviewDate} at ${interviewData.interviewTime} via ${interviewObj.interviewMode}.`,
          link: '/student/applications',
          metadata: { applicationId, interview: interviewObj },
        })
      }

      const studentUser = candidateStudentId ? await userStore.findById(candidateStudentId) : null
      const candidateEmail = normalizedResult.email || studentUser?.email || null

      const emailPayload = {
        candidateName: normalizedResult.candidateName || 'Candidate',
        email: candidateEmail,
        role: roleName,
        company: normalizedResult.company || 'Linear',
        interviewDate: interviewData.interviewDate,
        interviewTime: interviewData.interviewTime,
        interviewMode: interviewObj.interviewMode,
        meetingUrl: interviewObj.meetingUrl,
        instructions: interviewData.instructions,
        applicationId,
      }

      const sendPromise = isUpdate
        ? emailService.sendInterviewUpdatedEmail(emailPayload)
        : emailService.sendInterviewScheduledEmail(emailPayload)
      sendPromise.catch((err) => console.warn('Could not dispatch interview email:', err.message))
    } catch (e) {
      console.error('Error triggering interview notification/email:', e)
    }

    return normalizedResult
  },

  async addCandidateNote(recruiterId, applicationId, noteText, authorName = 'Recruiter') {
    assertProductionDatabase()

    const now = new Date()
    const timestamp =
      now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ', ' +
      now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })

    const newNote = {
      id: `note-${Date.now()}`,
      text: noteText.trim(),
      content: noteText.trim(),
      author: authorName,
      authorName,
      createdAt: timestamp,
    }

    let normalizedResult = null
    if (isDatabaseConnected()) {
      const doc = await Application.findOne({ id: applicationId })
      if (!doc) {
        throw new AppError(`Candidate application '${applicationId}' was not found.`, 404, 'RESOURCE_NOT_FOUND')
      }
      if (doc.recruiterId !== recruiterId) {
        throw new AppError(
          'Access denied. You do not have permission to view or manage another recruiter’s candidate application.',
          403,
          'FORBIDDEN'
        )
      }
      doc.notes.unshift(newNote)
      await doc.save()
      normalizedResult = mapApplicationDocToCandidate(doc.toObject())
    } else {
      const data = getMemoryData()
      const app = await this._verifyCandidateOwnership(data, recruiterId, applicationId)
      if (!Array.isArray(app.notes)) app.notes = []
      app.notes.unshift(newNote)
      normalizedResult = this._normalizeCandidate(app)
    }

    try {
      const candidateStudentId = normalizedResult.studentId || normalizedResult.candidateId
      if (candidateStudentId) {
        notificationStore.createNotification({
          userId: candidateStudentId,
          type: 'recruiter_activity',
          title: 'Application Activity',
          message: `Recruiter reviewed your profile for ${normalizedResult.roleApplied || 'your application'}.`,
          link: '/student/applications',
          metadata: { applicationId },
        })
      }
    } catch (e) {
      console.error('Error triggering recruiter activity notification:', e)
    }

    return {
      note: newNote,
      application: normalizedResult,
    }
  },

  async deleteRecruiterData(recruiterId) {
    assertProductionDatabase()
    if (!recruiterId) return { deletedJobsCount: 0 }

    if (isDatabaseConnected()) {
      const ownedJobs = await Job.find({ recruiterId }).select('id').lean()
      const ownedJobIds = ownedJobs.map((j) => j.id)

      await Promise.all([
        RecruiterProfile.deleteOne({ userId: recruiterId }),
        Job.deleteMany({ recruiterId }),
        Application.updateMany(
          { jobId: { $in: ownedJobIds } },
          { $set: { status: APPLICATION_STATUS.WITHDRAWN } }
        ),
      ])

      return { deletedJobsCount: ownedJobIds.length }
    }

    const data = getMemoryData()
    const recruiterJobs = data.jobs[recruiterId] || []
    const ownedJobIds = new Set(recruiterJobs.map((j) => j.id))

    const allJobs = await jobStore.getAllJobs()
    for (const j of allJobs) {
      if (j.recruiterId === recruiterId) {
        ownedJobIds.add(j.id)
      }
    }
    for (const jId of ownedJobIds) {
      await jobStore.removeJobById(jId)
    }

    delete data.jobs[recruiterId]
    delete data.applications[recruiterId]
    delete data.companyProfiles[recruiterId]

    // Clean up in-memory student applications & saved jobs referencing deleted jobs
    const studentMem = studentStore.readData()
    for (const sId of Object.keys(studentMem.applications || {})) {
      if (Array.isArray(studentMem.applications[sId])) {
        studentMem.applications[sId].forEach((app) => {
          if (ownedJobIds.has(app.jobId)) {
            app.status = APPLICATION_STATUS.WITHDRAWN
            app.statusLabel = 'Position Closed'
            app.latestUpdate = 'Position closed - Recruiter account deleted'
          }
        })
      }
    }
    for (const sId of Object.keys(studentMem.savedJobs || {})) {
      if (Array.isArray(studentMem.savedJobs[sId])) {
        studentMem.savedJobs[sId] = studentMem.savedJobs[sId].filter((sj) => !ownedJobIds.has(sj))
      }
    }

    return { deletedJobsCount: ownedJobIds.size }
  },
}

