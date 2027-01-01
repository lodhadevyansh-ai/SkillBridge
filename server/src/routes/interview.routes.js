import express from 'express'
import { authenticateToken, requireRole } from '../middleware/auth.middleware.js'
import { validateBody } from '../middleware/validate.middleware.js'
import {
  scheduleInterviewSchema,
  rescheduleInterviewSchema,
  submitFeedbackSchema,
} from '../validators/interview.validator.js'
import {
  scheduleInterview,
  getApplicationInterviews,
  getStudentInterviews,
  rescheduleInterview,
  submitInterviewFeedback,
  downloadInterviewIcs,
} from '../controllers/interview.controller.js'

const router = express.Router()

router.use(authenticateToken)

/**
 * @openapi
 * /api/interviews:
 *   post:
 *     operationId: scheduleInterviewRound
 *     tags: [Interviews]
 *     summary: Schedule a new interview round for an application
 *     description: Creates a standalone Interview round with conflict detection across the recruiter and assigned interviewers, updates application summary/stage, and dispatches an RFC 5545 .ics calendar invitation email.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateInterviewRoundRequest'
 *     responses:
 *       '201':
 *         description: Interview round scheduled.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/InterviewRound' }
 *                 message: { type: string }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *       '409':
 *         description: Duplicate round number or scheduling conflict (INTERVIEW_SCHEDULE_CONFLICT).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post('/', requireRole('recruiter'), validateBody(scheduleInterviewSchema), scheduleInterview)

/**
 * @openapi
 * /api/interviews/student:
 *   get:
 *     operationId: getStudentInterviews
 *     tags: [Interviews]
 *     summary: List interview rounds for the authenticated student
 *     description: Returns all interview rounds belonging to the authenticated student across applications. All internal recruiter feedback and scorecards are strictly stripped.
 *     x-required-role: student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     responses:
 *       '200':
 *         description: Student interview rounds returned (feedback stripped).
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/StudentInterviewRound' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/student', requireRole('student'), getStudentInterviews)

/**
 * @openapi
 * /api/interviews/application/{applicationId}:
 *   get:
 *     operationId: getApplicationInterviews
 *     tags: [Interviews]
 *     summary: Fetch all interview rounds for an application
 *     description: Returns ordered interview rounds for the given application. Enforces recruiter or student ownership. Internal recruiter feedback/scorecards are strictly stripped for student callers.
 *     x-required-role: recruiter,student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: path
 *         name: applicationId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: Interview rounds returned.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/InterviewRound' }
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get(
  '/application/:applicationId',
  requireRole('recruiter', 'student', 'admin'),
  getApplicationInterviews
)

/**
 * @openapi
 * /api/interviews/{id}/reschedule:
 *   patch:
 *     operationId: rescheduleInterviewRound
 *     tags: [Interviews]
 *     summary: Reschedule an interview round with history preservation
 *     description: Checks scheduling conflicts (excluding the interview being moved), appends the prior schedule to rescheduleHistory, updates status to rescheduled, and emails an updated .ics invite.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RescheduleInterviewRequest'
 *     responses:
 *       '200':
 *         description: Interview rescheduled.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/InterviewRound' }
 *                 message: { type: string }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *       '409':
 *         description: Scheduling conflict detected (INTERVIEW_SCHEDULE_CONFLICT).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.patch(
  '/:id/reschedule',
  requireRole('recruiter'),
  validateBody(rescheduleInterviewSchema),
  rescheduleInterview
)

/**
 * @openapi
 * /api/interviews/{id}/feedback:
 *   post:
 *     operationId: submitInterviewFeedback
 *     tags: [Interviews]
 *     summary: Submit or update structured recruiter interview scorecard
 *     description: Records criterion-level 1-5 scores, overallRating, hiring recommendation, and summary. Strictly recruiter-only and never exposed to students.
 *     x-required-role: recruiter
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *         csrfTokenHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SubmitInterviewFeedbackRequest'
 *     responses:
 *       '200':
 *         description: Interview feedback recorded.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data: { $ref: '#/components/schemas/InterviewRound' }
 *                 message: { type: string }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.post(
  '/:id/feedback',
  requireRole('recruiter'),
  validateBody(submitFeedbackSchema),
  submitInterviewFeedback
)

/**
 * @openapi
 * /api/interviews/{id}/ics:
 *   get:
 *     operationId: downloadInterviewIcs
 *     tags: [Interviews]
 *     summary: Download RFC 5545 .ics calendar invitation for an interview round
 *     description: Generates and serves a standards-compliant text/calendar (.ics) file for the interview. Enforces recruiter or student ownership.
 *     x-required-role: recruiter,student
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       '200':
 *         description: RFC 5545 calendar file.
 *         content:
 *           text/calendar:
 *             schema:
 *               type: string
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 *       '403':
 *         $ref: '#/components/responses/Forbidden'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/:id/ics', requireRole('recruiter', 'student', 'admin'), downloadInterviewIcs)

export default router
