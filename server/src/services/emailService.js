import { EmailLog } from '../models/EmailLog.js'
import { isDatabaseConnected } from '../config/database.js'
import { emailTemplates } from '../templates/emailTemplates.js'

// In-memory deduplication cache & dev/test log store (zero filesystem I/O)
const deduplicationCache = new Map()
const memoryEmailLogs = []
const DEDUPLICATION_COOLDOWN_MS = 5 * 60 * 1000 // 5 minutes

async function hasRecentIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return false
  const now = Date.now()
  const lastSent = deduplicationCache.get(idempotencyKey)
  if (lastSent && now - lastSent < DEDUPLICATION_COOLDOWN_MS) {
    return true
  }

  if (isDatabaseConnected()) {
    try {
      const cutoff = new Date(now - DEDUPLICATION_COOLDOWN_MS)
      const existing = await EmailLog.findOne({
        idempotencyKey,
        status: { $in: ['delivered', 'simulated_delivery'] },
        createdAt: { $gte: cutoff },
      })
        .select('_id')
        .lean()
      if (existing) {
        deduplicationCache.set(idempotencyKey, now)
        return true
      }
    } catch (err) {
      console.warn('[EmailService] Idempotency lookup warning:', err.message)
    }
  }

  return false
}

async function persistEmailLog(record) {
  // Always keep in-memory rolling buffer for non-DB test assertions
  memoryEmailLogs.unshift(record)
  if (memoryEmailLogs.length > 200) {
    memoryEmailLogs.length = 200
  }

  if (isDatabaseConnected()) {
    try {
      await EmailLog.create({
        id: record.id,
        to: record.to,
        from: record.from,
        subject: record.subject,
        status: record.status,
        providerId: record.providerId || null,
        idempotencyKey: record.idempotencyKey || null,
        error: record.error || null,
        metadata: record.metadata || {},
        createdAt: new Date(record.timestamp),
      })
    } catch (err) {
      // Containment: logging failures must never falsely report successful email delivery as failed
      console.warn('[EmailService] Failed to persist EmailLog to MongoDB:', err.message)
    }
  }
}

export const emailService = {
  /**
   * Send an email via Resend API with MongoDB EmailLog persistence, deduplication, and error containment
   */
  async sendEmail({ to, subject, html, text, attachments = [], idempotencyKey = null, metadata = {} }) {
    if (!to || !subject || (!html && !text)) {
      return {
        success: false,
        error: 'Missing required parameters: to, subject, and body (html/text) are required.',
      }
    }

    // 1. Deduplication check
    if (idempotencyKey) {
      const isDuplicate = await hasRecentIdempotencyKey(idempotencyKey)
      if (isDuplicate) {
        console.log(`[EmailService] Duplicate email suppressed for key: ${idempotencyKey}`)
        return {
          success: true,
          skipped: true,
          reason: 'Duplicate notification suppressed within cooldown window',
          idempotencyKey,
        }
      }
      deduplicationCache.set(idempotencyKey, Date.now())
    }

    const apiKey = process.env.RESEND_API_KEY
    const fromAddress = process.env.EMAIL_FROM || 'SkillBridge <notifications@skillbridge.io>'
    const recipients = Array.isArray(to) ? to : [to]
    const normalizedAttachments = Array.isArray(attachments)
      ? attachments
          .filter((a) => a && a.filename && a.content !== undefined)
          .map((a) => ({
            filename: a.filename,
            content: Buffer.isBuffer(a.content)
              ? a.content.toString('base64')
              : Buffer.from(String(a.content), 'utf8').toString('base64'),
            content_type: a.contentType || 'application/octet-stream',
          }))
      : []

    const record = {
      id: `email-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      to: recipients,
      from: fromAddress,
      subject,
      idempotencyKey: idempotencyKey || null,
      timestamp: new Date().toISOString(),
      metadata: {
        ...metadata,
        ...(normalizedAttachments.length > 0
          ? { attachmentFilenames: normalizedAttachments.map((a) => a.filename) }
          : {}),
      },
    }

    // 2. Deliver via Resend if a real production API key is provided
    const isMockOrDemoKey =
      !apiKey || apiKey.includes('demo') || apiKey.includes('test') || apiKey.includes('dummy')

    if (apiKey && apiKey.startsWith('re_') && !isMockOrDemoKey) {
      try {
        const resendPayload = {
          from: fromAddress,
          to: recipients,
          subject,
          html,
          text,
          ...(normalizedAttachments.length > 0 ? { attachments: normalizedAttachments } : {}),
        }
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(resendPayload),
        })

        const resData = await response.json()
        if (!response.ok) {
          throw new Error(resData.message || `Resend API returned status ${response.status}`)
        }

        record.status = 'delivered'
        record.providerId = resData.id
        await persistEmailLog(record)

        console.log(
          `[EmailService] Resend email dispatched to ${recipients.join(', ')}: "${subject}" (ID: ${resData.id})`
        )
        return { success: true, id: resData.id, status: 'delivered' }
      } catch (err) {
        console.error(`[EmailService] Delivery failure via Resend to ${recipients.join(', ')}:`, err.message)
        record.status = 'failed'
        record.error = err.message
        await persistEmailLog(record)

        return {
          success: false,
          error: err.message,
          fallbackLogged: true,
        }
      }
    } else {
      // 3. Fallback / Dev Mode: Record simulated delivery
      record.status = 'simulated_delivery'
      await persistEmailLog(record)
      console.log(`[EmailService] Simulated delivery to ${recipients.join(', ')}: "${subject}"`)
      return {
        success: true,
        id: record.id,
        status: 'simulated_delivery',
      }
    }
  },

  async sendRegistrationConfirmation({ name, email, role }) {
    const tpl = emailTemplates.registrationConfirmation({ name, email, role })
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: `reg-confirm-${email}`,
      metadata: { type: 'registration', role },
    })
  },

  async sendApplicationSubmissionEmail({
    studentName,
    email,
    role,
    company,
    appliedDate,
    resumeName,
    applicationId,
  }) {
    const tpl = emailTemplates.applicationSubmitted({
      studentName,
      role,
      company,
      appliedDate,
      resumeName,
      applicationId,
    })
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: `app-submit-${applicationId}`,
      metadata: { type: 'application_submitted', applicationId, role, company },
    })
  },

  async sendStatusChangeEmail({
    candidateName,
    email,
    role,
    company,
    newStage,
    stageLabel,
    note,
    applicationId,
  }) {
    const tpl = emailTemplates.applicationStatusUpdated({
      candidateName,
      role,
      company,
      newStage,
      stageLabel,
      note,
    })
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: `status-${applicationId}-${newStage}`,
      metadata: { type: 'status_change', applicationId, newStage },
    })
  },

  async sendInterviewScheduledEmail({
    candidateName,
    email,
    role,
    company,
    interviewDate,
    interviewTime,
    interviewMode,
    meetingUrl,
    instructions,
    applicationId,
  }) {
    const tpl = emailTemplates.interviewScheduled({
      candidateName,
      role,
      company,
      interviewDate,
      interviewTime,
      interviewMode,
      meetingUrl,
      instructions,
    })
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: `interview-sched-${applicationId}-${interviewDate}-${interviewTime}`,
      metadata: { type: 'interview_scheduled', applicationId, interviewDate },
    })
  },

  async sendInterviewUpdatedEmail({
    candidateName,
    email,
    role,
    company,
    roundNumber,
    roundName,
    interviewDate,
    interviewTime,
    timezone,
    durationMinutes,
    interviewMode,
    meetingUrl,
    instructions,
    reason,
    applicationId,
    icsContent = null,
    interviewId = null,
  }) {
    const tpl = emailTemplates.interviewUpdated({
      candidateName,
      role,
      company,
      roundNumber,
      roundName,
      interviewDate,
      interviewTime,
      timezone,
      durationMinutes,
      interviewMode,
      meetingUrl,
      instructions,
      reason,
    })
    const attachments = icsContent
      ? [
          {
            filename: `interview-${interviewId || applicationId || 'invite'}.ics`,
            content: icsContent,
            contentType: 'text/calendar; charset=utf-8; method=REQUEST',
          },
        ]
      : []
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      attachments,
      idempotencyKey: `interview-update-${interviewId || applicationId}-${interviewDate}-${interviewTime}-${email}`,
      metadata: { type: 'interview_updated', applicationId, interviewId, interviewDate },
    })
  },

  async sendInterviewRoundEmail({
    isReschedule = false,
    to,
    recipientName,
    role,
    company,
    roundNumber,
    roundName,
    interviewDate,
    interviewTime,
    timezone = 'UTC',
    durationMinutes = 45,
    interviewMode = 'video',
    meetingUrl = '',
    instructions = '',
    reason = '',
    applicationId,
    interviewId,
    icsContent = null,
  }) {
    if (!to) return { success: false, skipped: true, reason: 'No recipient email' }
    const baseUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173'
    const trackingUrl = `${baseUrl.replace(/\/$/, '')}/student/applications`
    const tpl = isReschedule
      ? emailTemplates.interviewUpdated({
          candidateName: recipientName,
          role,
          company,
          roundNumber,
          roundName,
          interviewDate,
          interviewTime,
          timezone,
          durationMinutes,
          interviewMode,
          meetingUrl,
          instructions,
          reason,
          trackingUrl,
        })
      : emailTemplates.interviewScheduled({
          candidateName: recipientName,
          role,
          company,
          roundNumber,
          roundName,
          interviewDate,
          interviewTime,
          timezone,
          durationMinutes,
          interviewMode,
          meetingUrl,
          instructions,
          trackingUrl,
        })

    const attachments = icsContent
      ? [
          {
            filename: `interview-${interviewId || 'invite'}.ics`,
            content: icsContent,
            contentType: 'text/calendar; charset=utf-8; method=REQUEST',
          },
        ]
      : []

    return this.sendEmail({
      to,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      attachments,
      idempotencyKey: `interview-${isReschedule ? 'resched' : 'sched'}-${interviewId}-${interviewDate}-${interviewTime}-${to}`,
      metadata: {
        type: isReschedule ? 'interview_rescheduled' : 'interview_scheduled',
        applicationId,
        interviewId,
        roundNumber,
      },
    })
  },

  async sendPasswordResetEmail({ name, email, resetUrl, expiresInMinutes = 60 }) {
    const tpl = emailTemplates.passwordReset({ name, resetUrl, expiresInMinutes })
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: `pwd-reset-${email}-${Math.floor(Date.now() / 60000)}`,
      metadata: { type: 'password_reset' },
    })
  },

  async sendEmailVerificationEmail({ name, email, verifyUrl, expiresInHours = 24 }) {
    const tpl = emailTemplates.emailVerification({ name, verifyUrl, expiresInHours })
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: `email-verify-${email}-${Math.floor(Date.now() / 60000)}`,
      metadata: { type: 'email_verification' },
    })
  },

  async sendAssessmentAssignedEmail({
    email,
    candidateName,
    assessmentTitle,
    assessmentType,
    summary,
    dueDate,
    roleTitle,
    submissionId,
  }) {
    if (!email) return { success: false, skipped: true, reason: 'No recipient email' }
    const baseUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173'
    const tpl = emailTemplates.assessmentAssigned({
      candidateName,
      assessmentTitle,
      assessmentType,
      summary,
      dueDate,
      roleTitle,
      assessmentsUrl: `${baseUrl.replace(/\/$/, '')}/student/assessments`,
    })
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: submissionId ? `assessment-assigned-${submissionId}` : null,
      metadata: { type: 'assessment_assigned', submissionId },
    })
  },

  async sendAssessmentGradedEmail({
    email,
    candidateName,
    assessmentTitle,
    score,
    maxScore,
    passed,
    feedback,
    submissionId,
  }) {
    if (!email) return { success: false, skipped: true, reason: 'No recipient email' }
    const baseUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173'
    const tpl = emailTemplates.assessmentGraded({
      candidateName,
      assessmentTitle,
      score,
      maxScore,
      passed,
      feedback,
      assessmentsUrl: `${baseUrl.replace(/\/$/, '')}/student/assessments`,
    })
    return this.sendEmail({
      to: email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      idempotencyKey: submissionId ? `assessment-graded-${submissionId}` : null,
      metadata: { type: 'assessment_graded', submissionId },
    })
  },

  /**
   * Retrieve recent delivery logs (returns in-memory buffer synchronously for dev/test; use getDeliveryLogsAsync for MongoDB)
   */
  getDeliveryLogs() {
    return [...memoryEmailLogs]
  },

  async getDeliveryLogsAsync(limit = 100) {
    if (isDatabaseConnected()) {
      return EmailLog.find({}).sort({ createdAt: -1 }).limit(limit).lean()
    }
    return memoryEmailLogs.slice(0, limit)
  },

  clearCache() {
    deduplicationCache.clear()
    memoryEmailLogs.length = 0
  },
}
