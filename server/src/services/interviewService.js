import crypto from 'crypto'
import { Interview } from '../models/Interview.js'
import { Application } from '../models/Application.js'
import { Job } from '../models/Job.js'
import { User } from '../models/User.js'
import { AppError } from '../utils/AppError.js'
import { generateInterviewIcs } from '../utils/icsGenerator.js'
import { notificationStore } from '../db/notificationStore.js'
import { emailService } from './emailService.js'
import { pipelineStateMachine } from './pipelineStateMachine.js'
import { APPLICATION_STATUS } from '../constants/applicationStatus.js'
import {
  normalizeLegacyInterviewMode,
  parseLegacyInterviewDateTime,
} from '../db/migrations/002_migrate_legacy_interviews.js'

function formatDateTimeForDisplay(dateInput, timezone = 'UTC') {
  const date = new Date(dateInput)
  try {
    const dateStr = date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      timeZone: timezone,
    })
    const timeStr = date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: timezone,
    })
    return { dateStr, timeStr }
  } catch {
    return {
      dateStr: date.toISOString().slice(0, 10),
      timeStr: `${date.toISOString().slice(11, 16)} UTC`,
    }
  }
}

/**
 * Format an Interview document into an API DTO.
 * CRITICAL SECURITY: When `role === 'student'`, strictly strips ALL internal recruiter feedback
 * (criteriaScores, overallRating, recommendation, summary, submittedBy, submittedAt).
 */
export function serializeInterview(doc, { role = 'recruiter', jobMeta = null } = {}) {
  if (!doc) return null
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc
  const scheduledAtIso = plain.scheduledAt ? new Date(plain.scheduledAt).toISOString() : null
  const endDate =
    plain.scheduledAt && plain.durationMinutes
      ? new Date(new Date(plain.scheduledAt).getTime() + plain.durationMinutes * 60 * 1000).toISOString()
      : null

  const base = {
    id: plain.id,
    applicationId: plain.applicationId,
    jobId: plain.jobId,
    studentId: plain.studentId,
    recruiterId: plain.recruiterId,
    roundNumber: plain.roundNumber,
    roundName: plain.roundName,
    scheduledAt: scheduledAtIso,
    endsAt: endDate,
    durationMinutes: plain.durationMinutes || 45,
    timezone: plain.timezone || 'UTC',
    mode: plain.mode || 'video',
    meetingLink: plain.meetingLink || '',
    instructions: plain.instructions || '',
    interviewers: Array.isArray(plain.interviewers)
      ? plain.interviewers.map((iv) => ({
          name: iv.name,
          email: iv.email || '',
          role: iv.role || '',
        }))
      : [],
    status: plain.status || 'scheduled',
    rescheduleHistory: Array.isArray(plain.rescheduleHistory)
      ? plain.rescheduleHistory.map((h) => ({
          previousScheduledAt: h.previousScheduledAt
            ? new Date(h.previousScheduledAt).toISOString()
            : null,
          newScheduledAt: h.newScheduledAt ? new Date(h.newScheduledAt).toISOString() : null,
          reason: h.reason || '',
          rescheduledBy: h.rescheduledBy,
          rescheduledAt: h.rescheduledAt ? new Date(h.rescheduledAt).toISOString() : null,
        }))
      : [],
    ...(jobMeta
      ? {
          jobTitle: jobMeta.title || jobMeta.jobTitle || '',
          company: jobMeta.company || '',
        }
      : {}),
    createdAt: plain.createdAt ? new Date(plain.createdAt).toISOString() : null,
    updatedAt: plain.updatedAt ? new Date(plain.updatedAt).toISOString() : null,
  }

  // Strictly redact all internal recruiter feedback for students
  if (role === 'student') {
    return base
  }

  return {
    ...base,
    feedback: plain.feedback
      ? {
          criteriaScores: Array.isArray(plain.feedback.criteriaScores)
            ? plain.feedback.criteriaScores.map((c) => ({
                criterion: c.criterion,
                score: c.score,
                comment: c.comment || '',
              }))
            : [],
          overallRating: plain.feedback.overallRating,
          recommendation: plain.feedback.recommendation,
          summary: plain.feedback.summary || '',
          submittedBy: plain.feedback.submittedBy,
          submittedAt: plain.feedback.submittedAt
            ? new Date(plain.feedback.submittedAt).toISOString()
            : null,
          updatedAt: plain.feedback.updatedAt
            ? new Date(plain.feedback.updatedAt).toISOString()
            : null,
        }
      : null,
  }
}

/**
 * Check for overlapping active interviews for the recruiter or any assigned interviewer.
 * Overlap condition: newStart < existingEnd AND newEnd > existingStart
 * Cancelled interviews are excluded.
 */
async function detectSchedulingConflict({
  recruiterId,
  interviewers = [],
  scheduledAt,
  durationMinutes,
  excludeInterviewId = null,
}) {
  const newStart = new Date(scheduledAt)
  const newEnd = new Date(newStart.getTime() + durationMinutes * 60 * 1000)

  // Bound the query window (+/- 12 hours around proposed start) for index efficiency
  const windowStart = new Date(newStart.getTime() - 12 * 60 * 60 * 1000)
  const windowEnd = new Date(newEnd.getTime() + 12 * 60 * 60 * 1000)

  const interviewerEmails = (interviewers || [])
    .map((iv) => (typeof iv?.email === 'string' ? iv.email.trim().toLowerCase() : ''))
    .filter(Boolean)

  const participantFilter =
    interviewerEmails.length > 0
      ? {
          $or: [
            { recruiterId },
            { 'interviewers.email': { $in: interviewerEmails } },
          ],
        }
      : { recruiterId }

  const query = {
    ...participantFilter,
    status: { $in: ['scheduled', 'rescheduled'] },
    scheduledAt: { $gte: windowStart, $lte: windowEnd },
    ...(excludeInterviewId ? { id: { $ne: excludeInterviewId } } : {}),
  }

  const candidates = await Interview.find(query)
    .select('id roundNumber roundName scheduledAt durationMinutes timezone recruiterId interviewers')
    .lean()

  for (const existing of candidates) {
    const existingStart = new Date(existing.scheduledAt)
    const existingDuration = existing.durationMinutes || 45
    const existingEnd = new Date(existingStart.getTime() + existingDuration * 60 * 1000)

    if (newStart.getTime() < existingEnd.getTime() && newEnd.getTime() > existingStart.getTime()) {
      const conflictScope =
        existing.recruiterId === recruiterId ? 'recruiter' : 'interviewer'
      return {
        conflictInterviewId: existing.id,
        conflictScope,
        conflictRoundName: existing.roundName,
        existingStart: existingStart.toISOString(),
        existingEnd: existingEnd.toISOString(),
        durationMinutes: existingDuration,
      }
    }
  }

  return null
}

/**
 * Send interview scheduled/rescheduled notifications and ICS emails safely.
 * Email/notification failures are contained so an already persisted interview is never lost.
 */
async function dispatchInterviewNotifications({
  interview,
  application,
  isReschedule = false,
  reason = '',
  organizerName = 'SkillBridge Recruiting',
  organizerEmail = 'notifications@skillbridge.io',
}) {
  const { dateStr, timeStr } = formatDateTimeForDisplay(interview.scheduledAt, interview.timezone)
  const roleTitle = application.jobTitle || 'Role'
  const companyName = application.company || 'Company'

  // 1. In-app notification for student
  try {
    await notificationStore.createNotification({
      userId: interview.studentId,
      type: isReschedule ? 'interview_updated' : 'interview_scheduled',
      title: isReschedule
        ? `Interview Rescheduled: Round ${interview.roundNumber}`
        : `Interview Scheduled: Round ${interview.roundNumber}`,
      message: `${interview.roundName} for ${roleTitle} at ${companyName} is set for ${dateStr} at ${timeStr} (${interview.timezone}).`,
      link: '/student/applications',
      metadata: {
        applicationId: interview.applicationId,
        interviewId: interview.id,
        roundNumber: interview.roundNumber,
      },
    })
  } catch (err) {
    console.warn('[InterviewService] Non-fatal notification error:', err.message)
  }

  // 2. Generate RFC 5545 ICS attachment
  let icsContent = null
  try {
    const studentUser = await User.findOne({ id: interview.studentId })
      .select('fullName email')
      .lean()
    const candidateEmail = studentUser?.email || application.studentEmail || ''
    const candidateName = studentUser?.fullName || application.studentName || 'Candidate'

    icsContent = generateInterviewIcs(interview, {
      roleTitle,
      companyName,
      candidateName,
      candidateEmail,
      organizerName,
      organizerEmail,
    })

    // 3. Send email to student
    if (candidateEmail) {
      await emailService.sendInterviewRoundEmail({
        isReschedule,
        to: candidateEmail,
        recipientName: candidateName,
        role: roleTitle,
        company: companyName,
        roundNumber: interview.roundNumber,
        roundName: interview.roundName,
        interviewDate: dateStr,
        interviewTime: timeStr,
        timezone: interview.timezone,
        durationMinutes: interview.durationMinutes,
        interviewMode: interview.mode,
        meetingUrl: interview.meetingLink,
        instructions: interview.instructions,
        reason,
        applicationId: interview.applicationId,
        interviewId: interview.id,
        icsContent,
      })
    }

    // 4. Notify assigned interviewers with email addresses
    if (Array.isArray(interview.interviewers)) {
      const sent = new Set([candidateEmail.toLowerCase()])
      for (const iv of interview.interviewers) {
        const ivEmail = (iv?.email || '').trim().toLowerCase()
        if (ivEmail && !sent.has(ivEmail)) {
          sent.add(ivEmail)
          await emailService.sendInterviewRoundEmail({
            isReschedule,
            to: ivEmail,
            recipientName: iv.name || 'Interviewer',
            role: roleTitle,
            company: companyName,
            roundNumber: interview.roundNumber,
            roundName: interview.roundName,
            interviewDate: dateStr,
            interviewTime: timeStr,
            timezone: interview.timezone,
            durationMinutes: interview.durationMinutes,
            interviewMode: interview.mode,
            meetingUrl: interview.meetingLink,
            instructions: interview.instructions,
            reason,
            applicationId: interview.applicationId,
            interviewId: interview.id,
            icsContent,
          })
        }
      }
    }
  } catch (err) {
    console.warn('[InterviewService] Non-fatal email/ICS dispatch error:', err.message)
  }
}

export const interviewService = {
  /**
   * POST /api/interviews — Schedule a new interview round for an owned application.
   */
  async scheduleInterview(recruiterId, payload, actorInfo = {}) {
    const application = await Application.findOne({ id: payload.applicationId })
    if (!application) {
      throw new AppError(
        `Application '${payload.applicationId}' not found.`,
        404,
        'APPLICATION_NOT_FOUND'
      )
    }

    if (application.recruiterId !== recruiterId) {
      throw new AppError(
        'Access denied. You do not own this candidate application.',
        403,
        'FORBIDDEN'
      )
    }

    // Prevent duplicate active (non-cancelled) round number on the same application
    const existingRound = await Interview.findOne({
      applicationId: application.id,
      roundNumber: payload.roundNumber,
      status: { $ne: 'cancelled' },
    })
      .select('id roundNumber roundName')
      .lean()

    if (existingRound) {
      throw new AppError(
        `Round ${payload.roundNumber} (${existingRound.roundName}) is already scheduled for this application. Use a new round number or reschedule the existing round.`,
        409,
        'DUPLICATE_INTERVIEW_ROUND'
      )
    }

    const scheduledAt = new Date(payload.scheduledAt)
    const durationMinutes = payload.durationMinutes || 45

    // Conflict check across recruiter & assigned interviewers
    const conflict = await detectSchedulingConflict({
      recruiterId,
      interviewers: payload.interviewers || [],
      scheduledAt,
      durationMinutes,
    })

    if (conflict) {
      throw new AppError(
        `Scheduling conflict detected: overlaps with an existing interview (${conflict.existingStart} – ${conflict.existingEnd}). Please choose another time slot.`,
        409,
        'INTERVIEW_SCHEDULE_CONFLICT',
        conflict
      )
    }

    const interviewId = `int_${crypto.randomUUID().slice(0, 12)}`
    const meetingLink =
      payload.meetingLink && payload.meetingLink.trim()
        ? payload.meetingLink.trim()
        : payload.mode === 'video'
        ? `https://meet.google.com/sb-${interviewId.replace(/[^a-z0-9]/gi, '').slice(0, 10)}`
        : ''

    const created = await Interview.create({
      id: interviewId,
      applicationId: application.id,
      jobId: application.jobId,
      studentId: application.studentId,
      recruiterId,
      roundNumber: payload.roundNumber,
      roundName: payload.roundName.trim(),
      scheduledAt,
      durationMinutes,
      timezone: payload.timezone || 'UTC',
      mode: payload.mode || 'video',
      meetingLink,
      instructions: payload.instructions || '',
      interviewers: payload.interviewers || [],
      status: 'scheduled',
      rescheduleHistory: [],
      feedback: null,
    })

    // Sync summary onto Application.interview for backward compatibility & advance stage to interview if applicable
    const { dateStr, timeStr } = formatDateTimeForDisplay(scheduledAt, created.timezone)
    application.interview = {
      id: created.id,
      date: dateStr,
      time: timeStr,
      mode: created.mode,
      link: created.meetingLink,
      instructions: created.instructions,
      scheduledAt: scheduledAt.toISOString(),
    }
    application.timeline.push({
      status: 'Interview Scheduled',
      date: dateStr,
      note: `Round ${created.roundNumber} (${created.roundName}) scheduled on ${dateStr} at ${timeStr} (${created.timezone}).`,
    })
    await application.save()

    // Attempt state-machine transition to interview stage if not already in interview/offer/hired
    if (
      ![
        APPLICATION_STATUS.INTERVIEW,
        APPLICATION_STATUS.OFFER,
        APPLICATION_STATUS.HIRED,
        APPLICATION_STATUS.REJECTED,
        APPLICATION_STATUS.WITHDRAWN,
      ].includes(application.status)
    ) {
      try {
        await pipelineStateMachine.transitionStage({
          recruiterId,
          applicationId: application.id,
          toStage: APPLICATION_STATUS.INTERVIEW,
          note: `Scheduled ${created.roundName} (Round ${created.roundNumber})`,
          actorId: recruiterId,
          actorRole: 'recruiter',
        })
      } catch {
        // Non-blocking if custom pipeline restricts direct jump
      }
    }

    await dispatchInterviewNotifications({
      interview: created.toObject(),
      application: application.toObject(),
      isReschedule: false,
      organizerName: actorInfo.fullName || 'SkillBridge Recruiting',
      organizerEmail: actorInfo.email || 'notifications@skillbridge.io',
    })

    return serializeInterview(created, {
      role: 'recruiter',
      jobMeta: { title: application.jobTitle, company: application.company },
    })
  },

  /**
   * GET /api/interviews/application/:applicationId
   * Enforces strict ownership and strips internal feedback for students.
   */
  async getApplicationInterviews(applicationId, requester) {
    const application = await Application.findOne({ id: applicationId })
      .select('id jobId studentId recruiterId jobTitle company')
      .lean()

    if (!application) {
      throw new AppError(`Application '${applicationId}' not found.`, 404, 'APPLICATION_NOT_FOUND')
    }

    if (requester.role === 'recruiter' && application.recruiterId !== requester.id) {
      throw new AppError(
        'Access denied. You do not own this application.',
        403,
        'FORBIDDEN'
      )
    }

    if (requester.role === 'student' && application.studentId !== requester.id) {
      throw new AppError(
        'Access denied. You can only view interviews for your own applications.',
        403,
        'FORBIDDEN'
      )
    }

    const docs = await Interview.find({ applicationId: application.id })
      .sort({ roundNumber: 1, scheduledAt: 1 })
      .lean()

    return docs.map((doc) =>
      serializeInterview(doc, {
        role: requester.role,
        jobMeta: { title: application.jobTitle, company: application.company },
      })
    )
  },

  /**
   * GET /api/interviews/student — Fetch all upcoming/recent interview rounds for authenticated student.
   * Strictly redacts all recruiter feedback.
   */
  async getStudentInterviews(studentId) {
    const docs = await Interview.find({ studentId })
      .sort({ scheduledAt: 1, roundNumber: 1 })
      .lean()

    if (docs.length === 0) return []

    const jobIds = Array.from(new Set(docs.map((d) => d.jobId).filter(Boolean)))
    const jobs = await Job.find({ id: { $in: jobIds } })
      .select('id title company')
      .lean()
    const jobMap = new Map(jobs.map((j) => [j.id, j]))

    return docs.map((doc) =>
      serializeInterview(doc, {
        role: 'student',
        jobMeta: jobMap.get(doc.jobId) || null,
      })
    )
  },

  /**
   * PATCH /api/interviews/:id/reschedule — Reschedule an existing interview while preserving history.
   */
  async rescheduleInterview(recruiterId, interviewId, payload, actorInfo = {}) {
    const interview = await Interview.findOne({ id: interviewId })
    if (!interview) {
      throw new AppError(`Interview '${interviewId}' not found.`, 404, 'INTERVIEW_NOT_FOUND')
    }

    if (interview.recruiterId !== recruiterId) {
      throw new AppError(
        'Access denied. You do not own this interview.',
        403,
        'FORBIDDEN'
      )
    }

    if (interview.status === 'cancelled' || interview.status === 'completed') {
      throw new AppError(
        `Cannot reschedule an interview with status '${interview.status}'.`,
        400,
        'INVALID_INTERVIEW_STATUS'
      )
    }

    const newScheduledAt = new Date(payload.scheduledAt)
    const nextDuration = payload.durationMinutes || interview.durationMinutes || 45
    const nextTimezone = payload.timezone || interview.timezone || 'UTC'

    const conflict = await detectSchedulingConflict({
      recruiterId,
      interviewers: interview.interviewers || [],
      scheduledAt: newScheduledAt,
      durationMinutes: nextDuration,
      excludeInterviewId: interview.id,
    })

    if (conflict) {
      throw new AppError(
        `Scheduling conflict detected: proposed time overlaps with another interview (${conflict.existingStart} – ${conflict.existingEnd}).`,
        409,
        'INTERVIEW_SCHEDULE_CONFLICT',
        conflict
      )
    }

    const previousScheduledAt = interview.scheduledAt
    interview.rescheduleHistory.push({
      previousScheduledAt,
      newScheduledAt,
      reason: payload.reason.trim(),
      rescheduledBy: recruiterId,
      rescheduledAt: new Date(),
    })

    interview.scheduledAt = newScheduledAt
    interview.durationMinutes = nextDuration
    interview.timezone = nextTimezone
    interview.status = 'rescheduled'
    await interview.save()

    // Sync Application.interview summary
    const application = await Application.findOne({ id: interview.applicationId })
    if (application) {
      const { dateStr, timeStr } = formatDateTimeForDisplay(newScheduledAt, nextTimezone)
      application.interview = {
        id: interview.id,
        date: dateStr,
        time: timeStr,
        mode: interview.mode,
        link: interview.meetingLink,
        instructions: interview.instructions,
        scheduledAt: newScheduledAt.toISOString(),
      }
      application.timeline.push({
        status: 'Interview Rescheduled',
        date: dateStr,
        note: `Round ${interview.roundNumber} (${interview.roundName}) rescheduled to ${dateStr} at ${timeStr} (${nextTimezone}). Reason: ${payload.reason.trim()}`,
      })
      await application.save()

      await dispatchInterviewNotifications({
        interview: interview.toObject(),
        application: application.toObject(),
        isReschedule: true,
        reason: payload.reason.trim(),
        organizerName: actorInfo.fullName || 'SkillBridge Recruiting',
        organizerEmail: actorInfo.email || 'notifications@skillbridge.io',
      })
    }

    return serializeInterview(interview, {
      role: 'recruiter',
      jobMeta: application
        ? { title: application.jobTitle, company: application.company }
        : null,
    })
  },

  /**
   * POST /api/interviews/:id/feedback — Submit or update structured rubric evaluation (Recruiter only).
   */
  async submitFeedback(recruiterId, interviewId, payload) {
    const interview = await Interview.findOne({ id: interviewId })
    if (!interview) {
      throw new AppError(`Interview '${interviewId}' not found.`, 404, 'INTERVIEW_NOT_FOUND')
    }

    if (interview.recruiterId !== recruiterId) {
      throw new AppError(
        'Access denied. You do not own this interview.',
        403,
        'FORBIDDEN'
      )
    }

    if (interview.status === 'cancelled') {
      throw new AppError(
        'Cannot submit feedback for a cancelled interview.',
        400,
        'INVALID_INTERVIEW_STATUS'
      )
    }

    const now = new Date()
    const isUpdate = Boolean(interview.feedback && interview.feedback.submittedAt)

    interview.feedback = {
      criteriaScores: payload.criteriaScores.map((c) => ({
        criterion: c.criterion.trim(),
        score: c.score,
        comment: (c.comment || '').trim(),
      })),
      overallRating: payload.overallRating,
      recommendation: payload.recommendation,
      summary: payload.summary.trim(),
      submittedBy: recruiterId,
      submittedAt: isUpdate ? interview.feedback.submittedAt : now,
      updatedAt: now,
    }

    if (interview.status === 'scheduled' || interview.status === 'rescheduled') {
      interview.status = 'completed'
    }

    await interview.save()

    return {
      interview: serializeInterview(interview, { role: 'recruiter' }),
      isUpdate,
    }
  },

  /**
   * GET /api/interviews/:id/ics — Generate RFC 5545 calendar file with ownership enforcement.
   */
  async generateInterviewIcsFile(interviewId, requester) {
    const interview = await Interview.findOne({ id: interviewId }).lean()
    if (!interview) {
      throw new AppError(`Interview '${interviewId}' not found.`, 404, 'INTERVIEW_NOT_FOUND')
    }

    if (requester.role === 'recruiter' && interview.recruiterId !== requester.id) {
      throw new AppError('Access denied. You do not own this interview.', 403, 'FORBIDDEN')
    }
    if (requester.role === 'student' && interview.studentId !== requester.id) {
      throw new AppError(
        'Access denied. You can only download calendar invitations for your own interviews.',
        403,
        'FORBIDDEN'
      )
    }

    const [application, studentUser, recruiterUser] = await Promise.all([
      Application.findOne({ id: interview.applicationId })
        .select('jobTitle company studentName studentEmail')
        .lean(),
      User.findOne({ id: interview.studentId }).select('fullName email').lean(),
      User.findOne({ id: interview.recruiterId }).select('fullName email').lean(),
    ])

    const content = generateInterviewIcs(interview, {
      roleTitle: application?.jobTitle || '',
      companyName: application?.company || '',
      candidateName: studentUser?.fullName || application?.studentName || 'Candidate',
      candidateEmail: studentUser?.email || application?.studentEmail || '',
      organizerName: recruiterUser?.fullName || 'SkillBridge Recruiting',
      organizerEmail: recruiterUser?.email || 'notifications@skillbridge.io',
    })

    return {
      filename: `skillbridge-interview-round-${interview.roundNumber}-${interview.id}.ics`,
      content,
      contentType: 'text/calendar; charset=utf-8',
    }
  },

  /**
   * Backward-compatibility helper for legacy POST /api/recruiter/candidates/:id/interview.
   * Persists a real Interview round in the Interview collection without overwriting prior rounds.
   */
  async scheduleLegacyRound(recruiterId, applicationId, legacyData, actorInfo = {}) {
    const existingRounds = await Interview.find({
      applicationId,
      status: { $ne: 'cancelled' },
    })
      .select('roundNumber')
      .sort({ roundNumber: -1 })
      .limit(1)
      .lean()

    const nextRoundNumber = existingRounds.length > 0 ? existingRounds[0].roundNumber + 1 : 1
    const parsedDate =
      parseLegacyInterviewDateTime({
        date: legacyData.interviewDate,
        time: legacyData.interviewTime,
      }) || new Date(Date.now() + 24 * 60 * 60 * 1000)

    return this.scheduleInterview(
      recruiterId,
      {
        applicationId,
        roundNumber: nextRoundNumber,
        roundName: legacyData.roundName || `Interview Round ${nextRoundNumber}`,
        scheduledAt: parsedDate.toISOString(),
        durationMinutes: Number(legacyData.durationMinutes) || 45,
        timezone: legacyData.timezone || 'UTC',
        mode: normalizeLegacyInterviewMode(legacyData.interviewMode),
        meetingLink: legacyData.meetingUrl || '',
        instructions: legacyData.instructions || '',
        interviewers: Array.isArray(legacyData.interviewers) ? legacyData.interviewers : [],
      },
      actorInfo
    )
  },
}
