import express from 'express'
import { searchSkillsHandler } from '../controllers/skill.controller.js'
import { authenticateToken } from '../middleware/auth.middleware.js'

const router = express.Router()

/**
 * @openapi
 * /api/skills/search:
 *   get:
 *     operationId: searchSkills
 *     tags: [Skills]
 *     summary: Autocomplete and search canonical skills and aliases
 *     description: Searches active skills in the MongoDB-backed Skill Taxonomy by canonical name, alias, slug, or conservative typo-tolerant fuzzy suggestion. Used by Student Profile and Recruiter Job Creation autocomplete inputs. Inactive skills are excluded.
 *     x-required-role: authenticated
 *     security:
 *       - bearerAuth: []
 *       - accessTokenCookie: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *           maxLength: 80
 *         description: Search query string (canonical name, alias, or typo).
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
 *         description: Optional taxonomy category filter.
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 15
 *     responses:
 *       '200':
 *         description: Matching active canonical skills returned.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Skill' }
 *                 pagination: { $ref: '#/components/schemas/PaginationMeta' }
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
 */
router.get('/search', authenticateToken, searchSkillsHandler)

export default router
