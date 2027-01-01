/**
 * Pure Node.js RFC 5545 (.ics) Calendar Invitation Generator for SkillBridge Interviews.
 *
 * Implements:
 * - UTC timestamps (DTSTAMP, DTSTART, DTEND) calculated from scheduledAt + durationMinutes
 * - RFC 5545 text escaping (\, ;, ,, newlines)
 * - RFC 5545 octet-aware line folding at 75 octets with CRLF + single space continuation
 * - ORGANIZER and ATTENDEE lines, SEQUENCE tracking, METHOD:REQUEST / METHOD:CANCEL
 */

/**
 * Format a JavaScript Date into RFC 5545 UTC timestamp: YYYYMMDDTHHMMSSZ
 */
export function formatIcsUtcDate(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date provided to ICS generator')
  }
  const pad = (n) => String(n).padStart(2, '0')
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  )
}

/**
 * Escape RFC 5545 TEXT property values:
 * backslash -> \\, semicolon -> \;, comma -> \,, CRLF/LF/CR -> \n
 */
export function escapeIcsText(value = '') {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

/**
 * Escape RFC 5545 parameter values (like CN="...") by stripping control chars and quotes.
 */
function sanitizeParamValue(value = '') {
  return String(value ?? '')
    .replace(/[\r\n"]/g, ' ')
    .replace(/[;:]/g, ' ')
    .trim()
}

/**
 * Fold a single ICS content line to <= 75 UTF-8 octets per RFC 5545 Section 3.1.
 */
export function foldIcsLine(line) {
  const str = String(line ?? '')
  if (Buffer.byteLength(str, 'utf8') <= 75) {
    return str
  }

  const chunks = []
  let current = ''
  let currentBytes = 0
  let maxBytes = 75

  for (const ch of str) {
    const chBytes = Buffer.byteLength(ch, 'utf8')
    if (currentBytes + chBytes > maxBytes) {
      chunks.push(current)
      current = ` ${ch}`
      currentBytes = 1 + chBytes
      maxBytes = 75
    } else {
      current += ch
      currentBytes += chBytes
    }
  }

  if (current) {
    chunks.push(current)
  }

  return chunks.join('\r\n')
}

/**
 * Generate a complete RFC 5545 VCALENDAR string for an interview round.
 *
 * @param {Object} interview - Interview document/DTO
 * @param {Object} [context] - Optional contextual metadata (roleTitle, companyName, candidate, organizer)
 * @returns {string} RFC 5545 compliant .ics content with CRLF line endings
 */
export function generateInterviewIcs(interview, context = {}) {
  if (!interview || !interview.scheduledAt) {
    throw new Error('Interview with valid scheduledAt is required to generate ICS')
  }

  const startDate = new Date(interview.scheduledAt)
  if (Number.isNaN(startDate.getTime())) {
    throw new Error('Interview scheduledAt is not a valid date')
  }

  const durationMinutes = Number.isInteger(interview.durationMinutes) && interview.durationMinutes > 0
    ? interview.durationMinutes
    : 45
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000)

  const isCancelled = interview.status === 'cancelled'
  const method = isCancelled ? 'CANCEL' : 'REQUEST'
  const status = isCancelled ? 'CANCELLED' : 'CONFIRMED'
  const sequence =
    typeof context.sequence === 'number'
      ? context.sequence
      : Array.isArray(interview.rescheduleHistory)
      ? interview.rescheduleHistory.length
      : 0

  const uid = `${interview.id || `int-${startDate.getTime()}`}@skillbridge.io`
  const dtStamp = formatIcsUtcDate(context.now || new Date())
  const dtStart = formatIcsUtcDate(startDate)
  const dtEnd = formatIcsUtcDate(endDate)

  const roundLabel = `Round ${interview.roundNumber || 1}: ${interview.roundName || 'Interview'}`
  const rolePart = context.roleTitle ? ` - ${context.roleTitle}` : ''
  const companyPart = context.companyName ? ` (${context.companyName})` : ''
  const summary = `${roundLabel}${rolePart}${companyPart}`

  const descriptionLines = [
    `SkillBridge Interview Invitation`,
    `Round: ${roundLabel}`,
    context.roleTitle ? `Role: ${context.roleTitle}` : null,
    context.companyName ? `Company: ${context.companyName}` : null,
    `Mode: ${interview.mode || 'video'}`,
    `Duration: ${durationMinutes} minutes`,
    `Timezone: ${interview.timezone || 'UTC'}`,
    interview.meetingLink ? `Meeting Link: ${interview.meetingLink}` : null,
    interview.instructions ? `Instructions: ${interview.instructions}` : null,
  ].filter(Boolean)

  const location =
    interview.meetingLink ||
    (interview.mode === 'phone'
      ? 'Phone Interview'
      : interview.mode === 'in-person'
      ? 'In-Person Interview'
      : 'Online Video Interview')

  const organizerName = sanitizeParamValue(context.organizerName || 'SkillBridge Recruiting')
  const organizerEmail = (context.organizerEmail || 'notifications@skillbridge.io').trim()

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SkillBridge//Interview Scheduler//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SEQUENCE:${sequence}`,
    `STATUS:${status}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    `LOCATION:${escapeIcsText(location)}`,
    `ORGANIZER;CN="${organizerName}":mailto:${organizerEmail}`,
  ]

  const seenEmails = new Set()

  if (context.candidateEmail && context.candidateEmail.includes('@')) {
    const email = context.candidateEmail.trim().toLowerCase()
    seenEmails.add(email)
    const cn = sanitizeParamValue(context.candidateName || 'Candidate')
    lines.push(
      `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN="${cn}":mailto:${email}`
    )
  }

  if (Array.isArray(interview.interviewers)) {
    for (const interviewer of interview.interviewers) {
      const email = typeof interviewer?.email === 'string' ? interviewer.email.trim().toLowerCase() : ''
      if (email && email.includes('@') && !seenEmails.has(email)) {
        seenEmails.add(email)
        const cn = sanitizeParamValue(interviewer.name || 'Interviewer')
        lines.push(
          `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN="${cn}":mailto:${email}`
        )
      }
    }
  }

  lines.push('END:VEVENT', 'END:VCALENDAR')

  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`
}
