import path from 'path'
import { fileURLToPath } from 'url'
import swaggerJsdoc from 'swagger-jsdoc'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const DEFAULT_PORT = process.env.PORT || 5000

/**
 * Determine whether API documentation endpoints (/api/docs and /api/docs.json)
 * should be exposed for the current runtime environment.
 *
 * - Non-production (development/test): enabled by default unless ENABLE_API_DOCS === 'false'
 * - Production: disabled by default unless ENABLE_API_DOCS === 'true'
 */
export function isApiDocsEnabled() {
  const raw = process.env.ENABLE_API_DOCS
  if (process.env.NODE_ENV === 'production') {
    return raw === 'true'
  }
  return raw !== 'false'
}

function buildServers() {
  const servers = [
    {
      url: '/',
      description: 'Current Origin (Single-Service Unified Server)',
    },
    {
      url: `http://localhost:${DEFAULT_PORT}`,
      description: 'Local Development Server',
    },
  ]

  const configuredProdUrl = (
    process.env.API_DOCS_SERVER_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '')

  if (configuredProdUrl) {
    servers.push({
      url: configuredProdUrl,
      description: 'Configured Deployment Server',
    })
  }

  return servers
}

export const swaggerDefinition = {
  openapi: '3.1.0',
  info: {
    title: 'SkillBridge API',
    version: '1.0.0',
    description: [
      'REST API for **SkillBridge — Career & Recruitment Management Platform**.',
      '',
      '### Authentication & Session Lifecycle',
      '- **Bearer JWT Authentication (`bearerAuth`)**: Login (`POST /api/auth/login`) and registration (`POST /api/auth/register`) return a short-lived JWT access token (`15m`) containing `userId`, `role`, and a unique `jti`. Send it as `Authorization: Bearer <token>`.',
      '- **HTTP-Only Cookie Authentication (`accessTokenCookie` / `refreshTokenCookie`)**: Authentication endpoints also set an HTTP-only `token` cookie (`15m`) and an HTTP-only `refreshToken` cookie (`7d`, `path: /api/auth/refresh`, `sameSite: lax`, `secure` in production). These cookies are managed automatically by the browser and cannot be read or edited by client-side JavaScript.',
      '- **Rotating Refresh Tokens & Reuse Detection**: `POST /api/auth/refresh` atomically rotates the `refreshToken` cookie and issues a new access token. Reusing an already-rotated refresh token triggers automatic revocation of the entire token family.',
      '- **Persistent Revocation & Logout**: `POST /api/auth/logout` revokes the current refresh session, records the access token `jti` in `RevokedToken`, and clears auth cookies. `POST /api/auth/logout-all` revokes all active sessions for the user.',
      '- **Double-Submit CSRF Protection (`csrfTokenHeader`)**: State-changing (`POST`, `PUT`, `PATCH`, `DELETE`) requests authenticated via cookies (including `POST /api/auth/refresh`) must send the `X-CSRF-Token` header matching the readable `skillbridge_csrf` cookie minted by `GET /api/auth/csrf-token`. Requests authenticated exclusively via `Authorization: Bearer <token>` (other than `/api/auth/refresh`) do not require a CSRF header.',
    ].join('\n'),
  },
  servers: buildServers(),
  tags: [
    { name: 'Health', description: 'Service liveness and MongoDB connectivity probe' },
    { name: 'Authentication', description: 'Registration, login, token refresh, password reset, email verification, and session management' },
    { name: 'Students', description: 'Student dashboard, analytics, profile, saved jobs, and application shortcuts' },
    { name: 'Resumes', description: 'Private binary resume upload (PDF/DOCX <= 5 MB), management, and signed download access' },
    { name: 'Jobs', description: 'Public and student job discovery, skill matching, bookmarking, and application submission' },
    { name: 'Applications', description: 'Student application tracking, details, and withdrawal' },
    { name: 'Recruiters', description: 'Recruiter workspace, company profile, job lifecycle, candidate pipeline, interviews, and notes' },
    { name: 'Pipelines', description: 'Configurable hiring pipeline templates and per-job stage workflows (Phase 3.2)' },
    { name: 'Assessments', description: 'Recruiter assessments, candidate assignment, student submission, rubric grading, and auto-advancement (Phase 3.4)' },
    { name: 'Interviews', description: 'Multi-round interview scheduling, conflict detection, rescheduling, structured scorecards, and RFC 5545 .ics calendar invites (Phase 3.5)' },
    { name: 'Admin', description: 'Platform governance, user moderation, job moderation, settings, analytics, and audit logs' },
    { name: 'Skills', description: 'Centralized Skill Taxonomy autocomplete search and admin taxonomy management' },
    { name: 'Notifications', description: 'User-scoped notification retrieval and read-state management' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'Short-lived JWT access token (15m TTL) returned by POST /api/auth/login, POST /api/auth/register, or POST /api/auth/refresh.',
      },
      accessTokenCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'token',
        description:
          'HTTP-only access token cookie managed by the browser. Cookie-authenticated mutations also require the X-CSRF-Token header.',
      },
      refreshTokenCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'refreshToken',
        description:
          'HTTP-only rotating refresh token cookie (7d TTL, path=/api/auth/refresh) managed by the browser.',
      },
      csrfTokenHeader: {
        type: 'apiKey',
        in: 'header',
        name: 'X-CSRF-Token',
        description:
          'Double-submit CSRF token matching the readable skillbridge_csrf cookie (obtainable via GET /api/auth/csrf-token). Required for cookie-authenticated state-changing requests and POST /api/auth/refresh.',
      },
    },
    schemas: {
      PaginationMeta: {
        type: 'object',
        description: 'Standardized pagination metadata (limit clamped at MAX_LIMIT = 50).',
        required: ['page', 'limit', 'total', 'totalPages'],
        properties: {
          page: { type: 'integer', minimum: 1, maximum: 10000, example: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 50, example: 10 },
          total: { type: 'integer', minimum: 0, example: 42 },
          totalPages: { type: 'integer', minimum: 0, example: 5 },
        },
      },
      ValidationIssue: {
        type: 'object',
        properties: {
          field: { type: 'string', example: 'email' },
          message: { type: 'string', example: 'Please enter a valid email address' },
        },
      },
      ErrorResponse: {
        type: 'object',
        description: 'Standardized operational error envelope returned by SkillBridge API endpoints.',
        required: ['success', 'message'],
        properties: {
          success: { type: 'boolean', enum: [false], example: false },
          message: { type: 'string', example: 'Resource not found' },
          code: { type: 'string', nullable: true, example: 'NOT_FOUND' },
          error: { type: 'string', nullable: true, description: 'Optional concise error summary.' },
          errors: {
            type: 'array',
            items: { $ref: '#/components/schemas/ValidationIssue' },
            description: 'Field-level validation issues when input validation fails.',
          },
          details: {
            type: 'object',
            additionalProperties: true,
            nullable: true,
            description: 'Optional structured operational details (never contains stack traces or secrets).',
          },
        },
      },
      SuccessMessageResponse: {
        type: 'object',
        required: ['success', 'message'],
        properties: {
          success: { type: 'boolean', enum: [true], example: true },
          message: { type: 'string', example: 'Operation completed successfully.' },
        },
      },
      HealthResponse: {
        type: 'object',
        required: ['success', 'status', 'database', 'service', 'environment', 'timestamp'],
        properties: {
          success: { type: 'boolean', example: true },
          status: { type: 'string', enum: ['healthy', 'unhealthy'], example: 'healthy' },
          database: { type: 'string', example: 'connected' },
          databaseLatencyMs: { type: 'number', nullable: true, example: 4 },
          uptimeSeconds: { type: 'integer', minimum: 0, example: 120 },
          service: { type: 'string', example: 'SkillBridge Unified Single-Service Server' },
          environment: { type: 'string', example: 'production' },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
      ReadinessResponse: {
        type: 'object',
        required: ['success', 'status', 'checks', 'environment', 'timestamp'],
        properties: {
          success: { type: 'boolean', example: true },
          status: { type: 'string', enum: ['ready', 'not_ready'], example: 'ready' },
          checks: {
            type: 'object',
            required: ['database', 'memory', 'frontendBundle'],
            properties: {
              database: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['ok', 'error'] },
                  latencyMs: { type: 'number', nullable: true, example: 6 },
                },
              },
              memory: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['ok', 'error'] },
                  heapUsedMb: { type: 'number', example: 64.2 },
                  maxHeapMb: { type: 'number', example: 512 },
                },
              },
              frontendBundle: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['ok', 'error'] },
                },
              },
            },
          },
          environment: { type: 'string', example: 'production' },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
      CsrfTokenResponse: {
        type: 'object',
        required: ['success', 'csrfToken'],
        properties: {
          success: { type: 'boolean', example: true },
          csrfToken: {
            type: 'string',
            description: 'Opaque double-submit token also written to the skillbridge_csrf cookie.',
            example: '<opaque-csrf-token>',
          },
        },
      },
      User: {
        type: 'object',
        description: 'Public user representation. Sensitive fields (passwordHash, token hashes) are never exposed.',
        required: ['id', 'fullName', 'email', 'role'],
        properties: {
          id: { type: 'string', example: 'usr_1710000000000' },
          fullName: { type: 'string', minLength: 2, maxLength: 80, example: 'Aarav Sharma' },
          email: { type: 'string', format: 'email', example: 'aarav.sharma@university.edu' },
          role: { type: 'string', enum: ['student', 'recruiter', 'admin'], example: 'student' },
          companyName: { type: 'string', nullable: true, example: 'Acme Cloud' },
          status: { type: 'string', enum: ['active', 'suspended', 'archived'], example: 'active' },
          isVerified: { type: 'boolean', example: true },
          emailVerifiedAt: { type: 'string', format: 'date-time', nullable: true },
          lastLoginAt: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      AuthResponse: {
        type: 'object',
        required: ['success', 'user'],
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Login successful' },
          token: {
            type: 'string',
            description: 'Short-lived JWT access token (15m).',
            example: '<jwt-access-token>',
          },
          expiresIn: { type: 'string', example: '15m' },
          user: { $ref: '#/components/schemas/User' },
        },
      },
      SessionInfo: {
        type: 'object',
        description: 'Active refresh-token session metadata (raw token hashes are never returned).',
        required: ['id', 'createdAt', 'expiresAt'],
        properties: {
          id: { type: 'string', example: '675f1a2b3c4d5e6f7a8b9c0d' },
          familyId: { type: 'string', example: 'fam_9a8b7c6d' },
          userAgent: { type: 'string', example: 'Mozilla/5.0' },
          ipAddress: { type: 'string', example: '127.0.0.1' },
          createdAt: { type: 'string', format: 'date-time' },
          lastUsedAt: { type: 'string', format: 'date-time', nullable: true },
          expiresAt: { type: 'string', format: 'date-time' },
          isCurrent: { type: 'boolean', example: true },
        },
      },
      Job: {
        type: 'object',
        required: ['id', 'title', 'company', 'status'],
        properties: {
          id: { type: 'string', example: 'job-1' },
          title: { type: 'string', minLength: 3, maxLength: 120, example: 'Frontend Developer' },
          company: { type: 'string', example: 'Razorpay' },
          recruiterId: { type: 'string', nullable: true, example: 'rec-1' },
          type: { type: 'string', example: 'Full-time' },
          arrangement: { type: 'string', example: 'Hybrid' },
          location: { type: 'string', example: 'Bengaluru, India' },
          experience: { type: 'string', example: '0-2 years' },
          stipend: { type: 'string', example: '₹12–16 LPA' },
          minSalary: { type: 'number', minimum: 0, example: 1200000 },
          maxSalary: { type: 'number', minimum: 0, example: 1600000 },
          description: { type: 'string', minLength: 10, maxLength: 5000 },
          responsibilities: { type: 'array', items: { type: 'string' } },
          requirements: { type: 'array', items: { type: 'string' } },
          skills: { type: 'array', items: { type: 'string' }, example: ['React', 'TypeScript', 'Node.js'] },
          status: {
            type: 'string',
            enum: ['Active', 'Draft', 'Closed', 'Under Review'],
            example: 'Active',
          },
          isArchived: { type: 'boolean', example: false },
          deletedAt: { type: 'string', format: 'date-time', nullable: true },
          applicantsCount: { type: 'integer', minimum: 0, example: 14 },
          shortlistedCount: { type: 'integer', minimum: 0, example: 4 },
          viewsCount: { type: 'integer', minimum: 0, example: 128 },
          closesOn: { type: 'string', nullable: true, example: '2026-12-31' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Application: {
        type: 'object',
        required: ['id', 'jobId', 'studentId', 'status'],
        properties: {
          id: { type: 'string', example: 'app-1710000000000' },
          jobId: { type: 'string', example: 'job-1' },
          studentId: { type: 'string', example: 'usr-student-1' },
          recruiterId: { type: 'string', nullable: true, example: 'rec-1' },
          status: {
            type: 'string',
            enum: ['applied', 'screening', 'shortlisted', 'assessment', 'interview', 'offer', 'hired', 'rejected', 'withdrawn'],
            example: 'screening',
          },
          currentStageId: { type: 'string', example: 'screening' },
          rejectionReason: { type: 'string', nullable: true },
          hiredAt: { type: 'string', format: 'date-time', nullable: true },
          offerDetails: {
            type: 'object',
            nullable: true,
            properties: {
              salary: { type: 'number', nullable: true },
              joiningDate: { type: 'string', format: 'date-time', nullable: true },
              expiresAt: { type: 'string', format: 'date-time', nullable: true },
              acceptedAt: { type: 'string', format: 'date-time', nullable: true },
            },
          },
          stageHistory: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                fromStage: { type: 'string', nullable: true },
                toStage: { type: 'string' },
                changedBy: { type: 'string', nullable: true },
                actorRole: { type: 'string', enum: ['student', 'recruiter', 'admin', 'system'] },
                reason: { type: 'string' },
                overrideTerminal: { type: 'boolean' },
                timestamp: { type: 'string', format: 'date-time' },
              },
            },
          },
          resumeName: { type: 'string', example: 'Aarav_Resume.pdf' },
          coverLetter: { type: 'string', nullable: true, maxLength: 3000 },
          portfolioUrl: { type: 'string', format: 'uri', nullable: true },
          phone: { type: 'string', nullable: true, maxLength: 20 },
          matchScore: { type: 'number', minimum: 0, maximum: 100, example: 82 },
          timeline: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                status: { type: 'string' },
                label: { type: 'string' },
                date: { type: 'string' },
                note: { type: 'string', nullable: true },
              },
            },
          },
          interview: {
            type: 'object',
            nullable: true,
            properties: {
              date: { type: 'string', example: '2026-12-30' },
              time: { type: 'string', example: '15:00' },
              mode: { type: 'string', example: 'Video Call' },
              meetingUrl: { type: 'string', nullable: true },
              instructions: { type: 'string', nullable: true },
            },
          },
          notes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                author: { type: 'string' },
                text: { type: 'string' },
                createdAt: { type: 'string', format: 'date-time' },
              },
            },
          },
          appliedAt: { type: 'string', format: 'date-time' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      ResumeMetadata: {
        type: 'object',
        description: 'Stored private resume metadata. Binary downloads require GET /api/student/resumes/{id}/access.',
        required: ['id', 'name'],
        properties: {
          id: { type: 'string', example: 'res-1710000000000' },
          name: { type: 'string', example: 'Aarav_Sharma_Resume.pdf' },
          size: { type: 'string', example: '248 KB' },
          publicId: { type: 'string', nullable: true, example: 'skillbridge/resumes/usr_1/res_1' },
          uploadedAt: { type: 'string', example: '2026-12-29T10:00:00.000Z' },
          isDefault: { type: 'boolean', example: true },
        },
      },
      ResumeParseJob: {
        type: 'object',
        description: 'AI resume parsing job status, Zod-validated extracted data, and confidence scores.',
        required: ['parseJobId', 'resumeId', 'status'],
        properties: {
          parseJobId: { type: 'string', example: 'rpj-1710000000000-ab12cd34' },
          resumeId: { type: 'string', example: 'res-1710000000000' },
          status: {
            type: 'string',
            enum: ['queued', 'processing', 'parsed', 'verified', 'failed'],
            example: 'parsed',
          },
          extractedData: {
            type: 'object',
            nullable: true,
            properties: {
              personalInfo: { type: 'object', additionalProperties: true },
              skills: { type: 'array', items: { type: 'string' } },
              education: { type: 'array', items: { type: 'object', additionalProperties: true } },
              experience: { type: 'array', items: { type: 'object', additionalProperties: true } },
              projects: { type: 'array', items: { type: 'object', additionalProperties: true } },
              certifications: { type: 'array', items: { type: 'object', additionalProperties: true } },
            },
          },
          confidenceScores: {
            type: 'object',
            properties: {
              skills: { type: 'number', minimum: 0, maximum: 1 },
              education: { type: 'number', minimum: 0, maximum: 1 },
              experience: { type: 'number', minimum: 0, maximum: 1 },
              projects: { type: 'number', minimum: 0, maximum: 1 },
              certifications: { type: 'number', minimum: 0, maximum: 1 },
            },
          },
          warnings: { type: 'array', items: { type: 'string' } },
          errorMessage: { type: 'string', nullable: true },
          verifiedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      ApplyParsedProfileRequest: {
        type: 'object',
        required: ['selectedSections', 'data'],
        properties: {
          selectedSections: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'string',
              enum: ['personalInfo', 'skills', 'education', 'experience', 'projects', 'certifications'],
            },
          },
          data: {
            type: 'object',
            properties: {
              personalInfo: { type: 'object', additionalProperties: true },
              skills: { type: 'array', items: { type: 'string' } },
              education: { type: 'array', items: { type: 'object', additionalProperties: true } },
              experience: { type: 'array', items: { type: 'object', additionalProperties: true } },
              projects: { type: 'array', items: { type: 'object', additionalProperties: true } },
              certifications: { type: 'array', items: { type: 'object', additionalProperties: true } },
            },
          },
        },
      },
      NormalizedSkill: {
        type: 'object',
        required: ['id', 'canonicalName', 'category', 'source', 'verified'],
        properties: {
          id: { type: 'string', example: 'ns_react' },
          skillId: { type: 'string', nullable: true },
          rawName: { type: 'string', example: 'React.js' },
          canonicalName: { type: 'string', example: 'React' },
          category: { type: 'string', example: 'Frontend' },
          proficiency: {
            type: 'string',
            enum: ['beginner', 'intermediate', 'advanced', 'expert', 'unknown'],
            example: 'unknown',
          },
          source: { type: 'string', enum: ['manual', 'parsed', 'project'] },
          sources: { type: 'array', items: { type: 'string', enum: ['manual', 'parsed', 'project'] } },
          verified: { type: 'boolean', example: true },
        },
      },
      ProfileCompleteness: {
        type: 'object',
        required: ['overallScore', 'sectionScores', 'missingSections', 'suggestions'],
        properties: {
          overallScore: { type: 'integer', minimum: 0, maximum: 100, example: 75 },
          sectionScores: { type: 'object', additionalProperties: true },
          missingSections: { type: 'array', items: { type: 'string' } },
          suggestions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                section: { type: 'string' },
                message: { type: 'string' },
                potentialScoreGain: { type: 'integer' },
                priority: { type: 'string', enum: ['high', 'medium', 'low'] },
              },
            },
          },
        },
      },
      VerifySkillsRequest: {
        type: 'object',
        required: ['action'],
        properties: {
          action: { type: 'string', enum: ['verify', 'reject'] },
          skillIds: { type: 'array', items: { type: 'string' } },
          canonicalNames: { type: 'array', items: { type: 'string' } },
        },
      },
      RecommendationAnalyticsData: {
        type: 'object',
        required: ['summary', 'byRank', 'trends', 'meta'],
        properties: {
          summary: {
            type: 'object',
            properties: {
              impressions: { type: 'integer', example: 240 },
              clicks: { type: 'integer', example: 54 },
              saves: { type: 'integer', example: 21 },
              applies: { type: 'integer', example: 14 },
              dismissals: { type: 'integer', example: 9 },
              totalEvents: { type: 'integer', example: 338 },
              ctr: { type: 'number', example: 22.5 },
              saveRate: { type: 'number', example: 8.75 },
              applyConversionRate: { type: 'number', example: 5.83 },
              dismissRate: { type: 'number', example: 3.75 },
              clickToApplyRate: { type: 'number', example: 25.93 },
              avgMatchScoreByAction: { type: 'object', additionalProperties: { type: 'number' } },
            },
          },
          byRank: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                rank: { type: 'integer', example: 1 },
                impressions: { type: 'integer', example: 40 },
                clicks: { type: 'integer', example: 14 },
                saves: { type: 'integer', example: 6 },
                applies: { type: 'integer', example: 4 },
                dismissals: { type: 'integer', example: 1 },
                ctr: { type: 'number', example: 35.0 },
                saveRate: { type: 'number', example: 15.0 },
                applyConversionRate: { type: 'number', example: 10.0 },
                dismissRate: { type: 'number', example: 2.5 },
              },
            },
          },
          trends: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                date: { type: 'string', example: '2026-04-10' },
                impressions: { type: 'integer' },
                clicks: { type: 'integer' },
                saves: { type: 'integer' },
                applies: { type: 'integer' },
                dismissals: { type: 'integer' },
                ctr: { type: 'number' },
                saveRate: { type: 'number' },
                applyConversionRate: { type: 'number' },
                dismissRate: { type: 'number' },
              },
            },
          },
          meta: {
            type: 'object',
            properties: {
              range: { type: 'string', enum: ['7d', '30d', '90d', 'all'] },
              startDate: { type: 'string', format: 'date-time', nullable: true },
              endDate: { type: 'string', format: 'date-time' },
              hasData: { type: 'boolean' },
              note: { type: 'string' },
            },
          },
        },
      },
      StudentProfile: {
        type: 'object',
        required: ['userId'],
        properties: {
          userId: { type: 'string', example: 'usr-student-1' },
          fullName: { type: 'string', example: 'Aarav Sharma' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string', nullable: true },
          location: { type: 'string', nullable: true, example: 'Bengaluru, India' },
          college: { type: 'string', nullable: true },
          degree: { type: 'string', nullable: true },
          classOf: { type: 'string', nullable: true },
          headline: { type: 'string', nullable: true, maxLength: 200 },
          about: { type: 'string', nullable: true, maxLength: 4000 },
          portfolioUrl: { type: 'string', nullable: true },
          linkedinUrl: { type: 'string', nullable: true },
          githubUrl: { type: 'string', nullable: true },
          openToWork: { type: 'boolean', example: true },
          skills: { type: 'array', items: { type: 'string' } },
          education: { type: 'array', items: { type: 'object', additionalProperties: true } },
          experience: { type: 'array', items: { type: 'object', additionalProperties: true } },
          projects: { type: 'array', items: { type: 'object', additionalProperties: true } },
          resumes: { type: 'array', items: { $ref: '#/components/schemas/ResumeMetadata' } },
          savedJobs: { type: 'array', items: { type: 'string' } },
          profileStrength: { type: 'integer', minimum: 0, maximum: 100, example: 85 },
        },
      },
      RecruiterProfile: {
        type: 'object',
        required: ['userId', 'companyName'],
        properties: {
          userId: { type: 'string', example: 'rec-1' },
          companyName: { type: 'string', example: 'Linear' },
          headline: { type: 'string', nullable: true },
          location: { type: 'string', nullable: true },
          website: { type: 'string', nullable: true },
          headquarters: { type: 'string', nullable: true },
          companySize: { type: 'string', nullable: true },
          description: { type: 'string', nullable: true },
          industry: { type: 'string', example: 'Technology' },
          leadRecruiter: { type: 'string', nullable: true },
          workEmail: { type: 'string', format: 'email', nullable: true },
          isVerified: { type: 'boolean', example: true },
        },
      },
      Notification: {
        type: 'object',
        required: ['id', 'userId', 'type', 'title', 'message', 'read'],
        properties: {
          id: { type: 'string', example: 'notif-1710000000000' },
          userId: { type: 'string', example: 'usr-student-1' },
          type: { type: 'string', example: 'status_change' },
          title: { type: 'string', example: 'Application Shortlisted' },
          message: { type: 'string', example: 'Your application for Frontend Developer has been shortlisted.' },
          link: { type: 'string', example: '/student/applications' },
          read: { type: 'boolean', example: false },
          metadata: { type: 'object', additionalProperties: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      AuditLog: {
        type: 'object',
        required: ['id', 'actorId', 'action', 'timestamp'],
        properties: {
          id: { type: 'string', example: 'audit-1710000000000' },
          actorId: { type: 'string', example: 'admin-1' },
          actorRole: { type: 'string', enum: ['student', 'recruiter', 'admin', 'system'] },
          action: { type: 'string', example: 'USER_SUSPENDED' },
          targetType: { type: 'string', example: 'user' },
          targetId: { type: 'string', example: 'usr-42' },
          details: { type: 'object', additionalProperties: true },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },

      // --- Request Body Schemas ---
      RegisterRequest: {
        type: 'object',
        required: ['fullName', 'email', 'password', 'confirmPassword', 'role', 'terms'],
        properties: {
          fullName: { type: 'string', minLength: 2, maxLength: 80, example: 'Aarav Sharma' },
          email: { type: 'string', format: 'email', example: 'aarav@university.edu' },
          password: { type: 'string', format: 'password', minLength: 6, maxLength: 100 },
          confirmPassword: { type: 'string', format: 'password', minLength: 6, maxLength: 100 },
          role: { type: 'string', enum: ['student', 'recruiter'], example: 'student' },
          companyName: {
            type: 'string',
            description: 'Required when role is recruiter.',
            example: 'Acme Cloud',
          },
          terms: { type: 'boolean', enum: [true], example: true },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'aarav@university.edu' },
          password: { type: 'string', format: 'password', minLength: 1 },
          role: { type: 'string', enum: ['student', 'recruiter', 'admin'], nullable: true },
        },
      },
      ForgotPasswordRequest: {
        type: 'object',
        required: ['email'],
        properties: {
          email: { type: 'string', format: 'email', example: 'aarav@university.edu' },
        },
      },
      ResetPasswordRequest: {
        type: 'object',
        required: ['token', 'password'],
        properties: {
          token: { type: 'string', minLength: 10, description: 'Single-use reset token from recovery email.' },
          password: { type: 'string', format: 'password', minLength: 8, maxLength: 100 },
          confirmPassword: { type: 'string', format: 'password', minLength: 8, maxLength: 100 },
        },
      },
      VerifyEmailRequest: {
        type: 'object',
        required: ['token'],
        properties: {
          token: { type: 'string', minLength: 10, description: 'Single-use email verification token.' },
        },
      },
      DeleteAccountRequest: {
        type: 'object',
        required: ['password', 'confirmation'],
        properties: {
          password: { type: 'string', format: 'password', minLength: 1 },
          confirmation: { type: 'string', enum: ['DELETE'], example: 'DELETE' },
        },
      },
      UpdateStudentProfileRequest: {
        type: 'object',
        properties: {
          fullName: { type: 'string', minLength: 2, maxLength: 80 },
          headline: { type: 'string', maxLength: 200, nullable: true },
          location: { type: 'string', maxLength: 100, nullable: true },
          phone: { type: 'string', maxLength: 30, nullable: true },
          email: { type: 'string', format: 'email' },
          about: { type: 'string', maxLength: 4000, nullable: true },
          skills: { type: 'array', items: { type: 'string' } },
          education: { type: 'array', items: { type: 'object', additionalProperties: true } },
          experience: { type: 'array', items: { type: 'object', additionalProperties: true } },
          projects: { type: 'array', items: { type: 'object', additionalProperties: true } },
          github: { type: 'string', nullable: true },
          linkedin: { type: 'string', nullable: true },
          portfolio: { type: 'string', nullable: true },
        },
      },
      CreateJobRequest: {
        type: 'object',
        required: ['title', 'description'],
        properties: {
          title: { type: 'string', minLength: 3, maxLength: 120, example: 'Backend Node.js Engineer' },
          description: { type: 'string', minLength: 10, maxLength: 5000 },
          type: { type: 'string', example: 'Full-time' },
          location: { type: 'string', example: 'Bengaluru' },
          arrangement: { type: 'string', example: 'Remote' },
          experience: { type: 'string', example: '1-3 years' },
          stipend: { type: 'string', example: '₹14–18 LPA' },
          minSalary: { type: 'number', minimum: 0, example: 1400000 },
          maxSalary: { type: 'number', minimum: 0, example: 1800000 },
          responsibilities: { type: 'array', items: { type: 'string' } },
          requirements: { type: 'array', items: { type: 'string' } },
          skills: { type: 'array', items: { type: 'string' }, example: ['Node.js', 'MongoDB', 'Express'] },
          status: { type: 'string', enum: ['Active', 'Draft', 'Closed', 'Under Review'] },
          closesOn: { type: 'string', example: '2026-12-31' },
        },
      },
      UpdateJobRequest: {
        type: 'object',
        description: 'Partial update payload for an existing recruiter job posting.',
        properties: {
          title: { type: 'string', minLength: 3, maxLength: 120 },
          description: { type: 'string', minLength: 10, maxLength: 5000 },
          type: { type: 'string' },
          location: { type: 'string' },
          arrangement: { type: 'string' },
          experience: { type: 'string' },
          stipend: { type: 'string' },
          minSalary: { type: 'number', minimum: 0 },
          maxSalary: { type: 'number', minimum: 0 },
          responsibilities: { type: 'array', items: { type: 'string' } },
          requirements: { type: 'array', items: { type: 'string' } },
          skills: { type: 'array', items: { type: 'string' } },
          status: { type: 'string', enum: ['Active', 'Draft', 'Closed', 'Under Review'] },
          closesOn: { type: 'string' },
        },
      },
      ApplyJobRequest: {
        type: 'object',
        required: ['resumeName'],
        properties: {
          resumeName: { type: 'string', minLength: 1, example: 'Aarav_Resume.pdf' },
          coverLetter: { type: 'string', maxLength: 3000, nullable: true },
          portfolioUrl: { type: 'string', format: 'uri', nullable: true },
          phone: { type: 'string', maxLength: 20, nullable: true },
        },
      },
      WithdrawApplicationRequest: {
        type: 'object',
        properties: {
          reason: { type: 'string', maxLength: 500, nullable: true, example: 'Accepted another offer' },
        },
      },
      UpdateCandidateStageRequest: {
        type: 'object',
        required: ['stage'],
        properties: {
          stage: {
            type: 'string',
            enum: ['applied', 'screening', 'shortlisted', 'assessment', 'interview', 'offer', 'hired', 'rejected'],
            description: 'Target canonical pipeline stage validated by pipelineStateMachine.',
            example: 'shortlisted',
          },
          reason: {
            type: 'string',
            maxLength: 1000,
            nullable: true,
            description: 'Required when rejecting a candidate (>= 3 chars) or overriding a terminal stage (>= 5 chars).',
          },
          note: { type: 'string', maxLength: 2000, nullable: true },
          overrideTerminal: {
            type: 'boolean',
            default: false,
            description: 'Must be true (with a meaningful reason) to reopen a hired or rejected application. Cannot override candidate-initiated withdrawn applications.',
          },
          offerDetails: {
            type: 'object',
            nullable: true,
            properties: {
              salary: { type: 'number', minimum: 1 },
              joiningDate: { type: 'string', format: 'date-time' },
              expiresAt: { type: 'string', format: 'date-time' },
              acceptedAt: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      BulkUpdateStageRequest: {
        type: 'object',
        required: ['applicationIds', 'stage'],
        properties: {
          applicationIds: {
            type: 'array',
            minItems: 1,
            maxItems: 50,
            items: { type: 'string' },
            example: ['app-101', 'app-102'],
          },
          stage: {
            type: 'string',
            enum: ['applied', 'screening', 'shortlisted', 'assessment', 'interview', 'offer', 'hired', 'rejected'],
            example: 'interview',
          },
          reason: { type: 'string', maxLength: 1000, nullable: true },
          note: { type: 'string', maxLength: 2000, nullable: true },
          overrideTerminal: { type: 'boolean', default: false },
          offerDetails: {
            type: 'object',
            nullable: true,
            properties: {
              salary: { type: 'number', minimum: 1 },
              joiningDate: { type: 'string', format: 'date-time' },
              expiresAt: { type: 'string', format: 'date-time' },
              acceptedAt: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      PipelineStageConfig: {
        type: 'object',
        required: ['stageId', 'name', 'canonicalCategory', 'order', 'color'],
        properties: {
          stageId: { type: 'string', example: 'stg_portfolio_rev' },
          name: { type: 'string', example: 'Portfolio Review' },
          canonicalCategory: {
            type: 'string',
            enum: ['applied', 'screening', 'shortlisted', 'assessment', 'interview', 'offer', 'hired', 'rejected'],
            example: 'screening',
          },
          order: { type: 'integer', minimum: 0, example: 1 },
          color: { type: 'string', example: '#3B82F6' },
          isTerminal: { type: 'boolean', example: false },
          allowedNextStageIds: { type: 'array', items: { type: 'string' } },
          autoNotifyCandidate: { type: 'boolean', example: true },
        },
      },
      HiringPipeline: {
        type: 'object',
        required: ['id', 'recruiterId', 'name', 'stages'],
        properties: {
          id: { type: 'string', example: 'pipe_1710000000000_a1b2c3d4' },
          recruiterId: { type: 'string', example: 'usr-rec-1' },
          jobId: { type: 'string', nullable: true, example: null },
          sourceTemplateId: { type: 'string', nullable: true },
          name: { type: 'string', example: 'Backend Engineering Pipeline' },
          isDefault: { type: 'boolean', example: false },
          stages: {
            type: 'array',
            items: { $ref: '#/components/schemas/PipelineStageConfig' },
          },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreatePipelineRequest: {
        type: 'object',
        required: ['name', 'stages'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 120 },
          isDefault: { type: 'boolean', default: false },
          stages: {
            type: 'array',
            minItems: 2,
            maxItems: 20,
            items: { $ref: '#/components/schemas/PipelineStageConfig' },
          },
        },
      },
      UpdatePipelineRequest: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 120 },
          isDefault: { type: 'boolean' },
          stages: {
            type: 'array',
            minItems: 2,
            maxItems: 20,
            items: { $ref: '#/components/schemas/PipelineStageConfig' },
          },
          stageMigrations: {
            type: 'object',
            additionalProperties: { type: 'string' },
          },
        },
      },
      AssignJobPipelineRequest: {
        type: 'object',
        properties: {
          templateId: { type: 'string' },
          customPipeline: { $ref: '#/components/schemas/CreatePipelineRequest' },
          saveAsTemplate: { type: 'boolean', default: false },
          templateName: { type: 'string' },
          stageMigrations: {
            type: 'object',
            additionalProperties: { type: 'string' },
          },
        },
      },
      KanbanCandidateCard: {
        type: 'object',
        required: ['id', 'applicationId', 'studentId', 'candidateName', 'currentStageId', 'stageName', 'canonicalCategory'],
        properties: {
          id: { type: 'string' },
          applicationId: { type: 'string' },
          studentId: { type: 'string' },
          candidateName: { type: 'string' },
          avatarUrl: { type: 'string', nullable: true },
          college: { type: 'string', nullable: true },
          headline: { type: 'string', nullable: true },
          currentStageId: { type: 'string' },
          stageName: { type: 'string' },
          canonicalCategory: { type: 'string' },
          matchScore: { type: 'number', nullable: true },
          topSkills: { type: 'array', items: { type: 'string' } },
          appliedAt: { type: 'string', format: 'date-time', nullable: true },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
          rejectionReason: { type: 'string', nullable: true },
        },
      },
      JobBoardData: {
        type: 'object',
        required: ['jobId', 'pipeline', 'columns', 'totalCandidates'],
        properties: {
          jobId: { type: 'string' },
          pipeline: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              stages: {
                type: 'array',
                items: { $ref: '#/components/schemas/PipelineStageConfig' },
              },
            },
          },
          columns: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                stageId: { type: 'string' },
                name: { type: 'string' },
                canonicalCategory: { type: 'string' },
                color: { type: 'string' },
                order: { type: 'integer' },
                isTerminal: { type: 'boolean' },
                allowedNextStageIds: { type: 'array', items: { type: 'string' } },
                count: { type: 'integer' },
                candidates: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/KanbanCandidateCard' },
                },
              },
            },
          },
          totalCandidates: { type: 'integer' },
        },
      },
      Assessment: {
        type: 'object',
        required: ['id', 'jobId', 'recruiterId', 'title', 'type', 'instructions', 'maxScore', 'passingScore'],
        properties: {
          id: { type: 'string' },
          jobId: { type: 'string' },
          recruiterId: { type: 'string' },
          title: { type: 'string' },
          type: { type: 'string', enum: ['coding', 'design', 'case_study', 'mcq'] },
          instructions: { type: 'string' },
          resourceLinks: { type: 'array', items: { type: 'string', format: 'uri' } },
          maxScore: { type: 'number' },
          passingScore: { type: 'number' },
          defaultDeadlineDays: { type: 'integer' },
          autoAdvanceOnPass: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      AssessmentSubmission: {
        type: 'object',
        required: ['id', 'assessmentId', 'applicationId', 'studentId', 'recruiterId', 'status', 'dueAt'],
        properties: {
          id: { type: 'string' },
          assessmentId: { type: 'string' },
          applicationId: { type: 'string' },
          jobId: { type: 'string' },
          studentId: { type: 'string' },
          recruiterId: { type: 'string' },
          status: { type: 'string', enum: ['assigned', 'submitted', 'graded', 'expired'] },
          submissionUrl: { type: 'string', nullable: true },
          submissionNotes: { type: 'string' },
          submittedAt: { type: 'string', format: 'date-time', nullable: true },
          dueAt: { type: 'string', format: 'date-time' },
          score: { type: 'number', nullable: true },
          rubricBreakdown: { type: 'array', items: { type: 'object', additionalProperties: true } },
          feedback: { type: 'string' },
          passed: { type: 'boolean', nullable: true },
          gradedBy: { type: 'string', nullable: true },
          gradedAt: { type: 'string', format: 'date-time', nullable: true },
          autoAdvanceResult: { type: 'object', nullable: true, additionalProperties: true },
        },
      },
      StudentAssessmentItem: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          submissionId: { type: 'string' },
          assessmentId: { type: 'string' },
          jobTitle: { type: 'string' },
          company: { type: 'string' },
          title: { type: 'string' },
          type: { type: 'string', enum: ['coding', 'design', 'case_study', 'mcq'] },
          instructions: { type: 'string' },
          resourceLinks: { type: 'array', items: { type: 'string' } },
          maxScore: { type: 'number' },
          passingScore: { type: 'number' },
          status: { type: 'string', enum: ['assigned', 'submitted', 'graded', 'expired'] },
          dueAt: { type: 'string', format: 'date-time' },
          submittedAt: { type: 'string', format: 'date-time', nullable: true },
          submissionUrl: { type: 'string', nullable: true },
          score: { type: 'number', nullable: true },
          passed: { type: 'boolean', nullable: true },
          rubricBreakdown: { type: 'array', items: { type: 'object', additionalProperties: true } },
          feedback: { type: 'string' },
        },
      },
      CreateAssessmentRequest: {
        type: 'object',
        required: ['jobId', 'title', 'type', 'instructions', 'passingScore'],
        properties: {
          jobId: { type: 'string' },
          title: { type: 'string', minLength: 3, maxLength: 140 },
          type: { type: 'string', enum: ['coding', 'design', 'case_study', 'mcq'] },
          instructions: { type: 'string', minLength: 10, maxLength: 5000 },
          resourceLinks: { type: 'array', items: { type: 'string', format: 'uri' } },
          maxScore: { type: 'number', default: 100 },
          passingScore: { type: 'number' },
          defaultDeadlineDays: { type: 'integer', default: 5 },
          autoAdvanceOnPass: { type: 'boolean', default: false },
        },
      },
      AssignAssessmentRequest: {
        type: 'object',
        required: ['applicationIds'],
        properties: {
          applicationIds: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'string' } },
          deadlineDays: { type: 'integer', minimum: 1, maximum: 60 },
        },
      },
      SubmitAssessmentRequest: {
        type: 'object',
        required: ['submissionUrl'],
        properties: {
          submissionUrl: { type: 'string', format: 'uri' },
          submissionNotes: { type: 'string', maxLength: 3000 },
        },
      },
      GradeSubmissionRequest: {
        type: 'object',
        required: ['score'],
        properties: {
          score: { type: 'number', minimum: 0 },
          rubricBreakdown: {
            type: 'array',
            items: {
              type: 'object',
              required: ['criterion', 'score', 'maxScore'],
              properties: {
                criterion: { type: 'string' },
                score: { type: 'number', minimum: 0 },
                maxScore: { type: 'number', minimum: 1 },
                comment: { type: 'string' },
              },
            },
          },
          feedback: { type: 'string', maxLength: 3000 },
          passed: { type: 'boolean', description: 'Ignored by server; derived from score >= passingScore.' },
        },
      },
      ScheduleInterviewRequest: {
        type: 'object',
        required: ['interviewDate', 'interviewTime'],
        properties: {
          interviewDate: { type: 'string', minLength: 1, example: '2026-12-30' },
          interviewTime: { type: 'string', minLength: 1, example: '15:00' },
          interviewMode: { type: 'string', example: 'Video Call' },
          meetingUrl: { type: 'string', nullable: true, example: 'https://meet.google.com/abc-defg-hij' },
          instructions: { type: 'string', maxLength: 2000, nullable: true },
        },
      },
      InterviewRound: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          applicationId: { type: 'string' },
          jobId: { type: 'string' },
          studentId: { type: 'string' },
          recruiterId: { type: 'string' },
          roundNumber: { type: 'integer', minimum: 1 },
          roundName: { type: 'string' },
          scheduledAt: { type: 'string', format: 'date-time' },
          endsAt: { type: 'string', format: 'date-time' },
          durationMinutes: { type: 'integer', minimum: 5, maximum: 480 },
          timezone: { type: 'string' },
          mode: { type: 'string', enum: ['video', 'in-person', 'phone'] },
          meetingLink: { type: 'string' },
          instructions: { type: 'string' },
          interviewers: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                email: { type: 'string' },
                role: { type: 'string' },
              },
            },
          },
          status: { type: 'string', enum: ['scheduled', 'completed', 'cancelled', 'rescheduled', 'no_show'] },
          rescheduleHistory: { type: 'array', items: { type: 'object', additionalProperties: true } },
          feedback: {
            type: 'object',
            nullable: true,
            properties: {
              criteriaScores: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    criterion: { type: 'string' },
                    score: { type: 'integer', minimum: 1, maximum: 5 },
                    comment: { type: 'string' },
                  },
                },
              },
              overallRating: { type: 'number', minimum: 1, maximum: 5 },
              recommendation: { type: 'string', enum: ['strong_hire', 'hire', 'neutral', 'no_hire'] },
              summary: { type: 'string' },
              submittedBy: { type: 'string' },
              submittedAt: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      StudentInterviewRound: {
        type: 'object',
        description: 'Student-safe interview round view with all internal recruiter feedback stripped.',
        properties: {
          id: { type: 'string' },
          applicationId: { type: 'string' },
          jobId: { type: 'string' },
          jobTitle: { type: 'string' },
          company: { type: 'string' },
          roundNumber: { type: 'integer' },
          roundName: { type: 'string' },
          scheduledAt: { type: 'string', format: 'date-time' },
          durationMinutes: { type: 'integer' },
          timezone: { type: 'string' },
          mode: { type: 'string', enum: ['video', 'in-person', 'phone'] },
          meetingLink: { type: 'string' },
          instructions: { type: 'string' },
          status: { type: 'string', enum: ['scheduled', 'completed', 'cancelled', 'rescheduled', 'no_show'] },
        },
      },
      CreateInterviewRoundRequest: {
        type: 'object',
        required: ['applicationId', 'roundNumber', 'roundName', 'scheduledAt'],
        properties: {
          applicationId: { type: 'string' },
          roundNumber: { type: 'integer', minimum: 1, maximum: 20 },
          roundName: { type: 'string', minLength: 2, maxLength: 120 },
          scheduledAt: { type: 'string', format: 'date-time' },
          durationMinutes: { type: 'integer', minimum: 5, maximum: 480, default: 45 },
          timezone: { type: 'string', default: 'UTC' },
          mode: { type: 'string', enum: ['video', 'in-person', 'phone'], default: 'video' },
          meetingLink: { type: 'string', format: 'uri' },
          instructions: { type: 'string', maxLength: 3000 },
          interviewers: {
            type: 'array',
            items: {
              type: 'object',
              required: ['name'],
              properties: {
                name: { type: 'string' },
                email: { type: 'string', format: 'email' },
                role: { type: 'string' },
              },
            },
          },
        },
      },
      RescheduleInterviewRequest: {
        type: 'object',
        required: ['scheduledAt', 'reason'],
        properties: {
          scheduledAt: { type: 'string', format: 'date-time' },
          durationMinutes: { type: 'integer', minimum: 5, maximum: 480 },
          timezone: { type: 'string' },
          reason: { type: 'string', minLength: 2, maxLength: 500 },
        },
      },
      SubmitInterviewFeedbackRequest: {
        type: 'object',
        required: ['criteriaScores', 'overallRating', 'recommendation', 'summary'],
        properties: {
          criteriaScores: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['criterion', 'score'],
              properties: {
                criterion: { type: 'string' },
                score: { type: 'integer', minimum: 1, maximum: 5 },
                comment: { type: 'string' },
              },
            },
          },
          overallRating: { type: 'number', minimum: 1, maximum: 5 },
          recommendation: { type: 'string', enum: ['strong_hire', 'hire', 'neutral', 'no_hire'] },
          summary: { type: 'string', minLength: 5, maxLength: 3000 },
        },
      },
      AddCandidateNoteRequest: {
        type: 'object',
        description: 'At least one of `text` or `note` must be non-blank.',
        properties: {
          text: { type: 'string', example: 'Strong React fundamentals and system design clarity.' },
          note: { type: 'string' },
        },
      },
      SuspendUserRequest: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: { type: 'string', minLength: 3, example: 'Violation of platform spam policy' },
        },
      },
      RemoveJobRequest: {
        type: 'object',
        properties: {
          reason: { type: 'string', example: 'Duplicate or fraudulent listing' },
        },
      },
      UpdateRecruiterProfileRequest: {
        type: 'object',
        properties: {
          companyName: { type: 'string' },
          headline: { type: 'string' },
          location: { type: 'string' },
          website: { type: 'string' },
          headquarters: { type: 'string' },
          companySize: { type: 'string' },
          description: { type: 'string' },
          industry: { type: 'string' },
          leadRecruiter: { type: 'string' },
          workEmail: { type: 'string', format: 'email' },
        },
      },
      UpdateAdminSettingsRequest: {
        type: 'object',
        additionalProperties: true,
        description: 'Platform configuration fields managed by administrators.',
      },
      Skill: {
        type: 'object',
        properties: {
          id: { type: 'string', example: '674f1c2e9c0a1b2c3d4e5f60' },
          canonicalName: { type: 'string', example: 'React' },
          slug: { type: 'string', example: 'react' },
          category: { type: 'string', example: 'Frontend Development' },
          aliases: { type: 'array', items: { type: 'string' }, example: ['React.js', 'ReactJS'] },
          parentSkillSlug: { type: ['string', 'null'], example: 'javascript' },
          relatedSlugs: { type: 'array', items: { type: 'string' }, example: ['next-js', 'redux', 'typescript'] },
          learningResources: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                url: { type: 'string', format: 'uri' },
                provider: { type: 'string' },
                resourceType: { type: 'string' },
              },
            },
          },
          demandScore: { type: 'number', minimum: 0, maximum: 100, example: 95 },
          learningTips: { type: 'string' },
          estHours: { type: 'number', minimum: 0, example: 30 },
          isActive: { type: 'boolean', example: true },
          matchType: { type: 'string', example: 'alias' },
          isFuzzySuggestion: { type: 'boolean', example: false },
        },
      },
      SkillCreateRequest: {
        type: 'object',
        required: ['canonicalName', 'category'],
        properties: {
          canonicalName: { type: 'string', minLength: 1, maxLength: 100, example: 'GraphQL' },
          slug: { type: 'string', example: 'graphql' },
          category: { type: 'string', example: 'Backend Development' },
          aliases: { type: 'array', items: { type: 'string' }, example: ['GQL'] },
          parentSkillSlug: { type: ['string', 'null'], example: null },
          relatedSlugs: { type: 'array', items: { type: 'string' }, example: ['rest-apis'] },
          learningResources: { type: 'array', items: { type: 'object', additionalProperties: true } },
          demandScore: { type: 'number', minimum: 0, maximum: 100 },
          learningTips: { type: 'string' },
          estHours: { type: 'number', minimum: 0 },
          isActive: { type: 'boolean' },
        },
      },
      SkillUpdateRequest: {
        type: 'object',
        properties: {
          canonicalName: { type: 'string', minLength: 1, maxLength: 100 },
          category: { type: 'string' },
          aliases: { type: 'array', items: { type: 'string' } },
          parentSkillSlug: { type: ['string', 'null'] },
          relatedSlugs: { type: 'array', items: { type: 'string' } },
          learningResources: { type: 'array', items: { type: 'object', additionalProperties: true } },
          demandScore: { type: 'number', minimum: 0, maximum: 100 },
          learningTips: { type: 'string' },
          estHours: { type: 'number', minimum: 0 },
          isActive: { type: 'boolean' },
        },
      },
      SkillMergeRequest: {
        type: 'object',
        required: ['sourceSkillId', 'targetSkillId'],
        properties: {
          sourceSkillId: { type: 'string', description: 'ID or slug of the obsolete duplicate skill to deactivate and merge.' },
          targetSkillId: { type: 'string', description: 'ID or slug of the active canonical skill to keep.' },
        },
      },
      SemanticMatchResponse: {
        type: 'object',
        properties: {
          overallScore: { type: 'number', minimum: 0, maximum: 100, example: 85 },
          matchScore: { type: 'number', minimum: 0, maximum: 100, example: 85 },
          matchLevel: { type: 'string', example: 'High Compatibility' },
          matchingMode: { type: 'string', enum: ['hybrid', 'fallback'], example: 'hybrid' },
          semanticAvailable: { type: 'boolean', example: true },
          fallbackReason: { type: ['string', 'null'], example: null },
          breakdown: {
            type: 'object',
            properties: {
              semantic: { type: ['number', 'null'], minimum: 0, maximum: 100, example: 88 },
              skills: { type: 'number', minimum: 0, maximum: 100, example: 90 },
              experienceEducation: { type: 'number', minimum: 0, maximum: 100, example: 75 },
              locationMode: { type: 'number', minimum: 0, maximum: 100, example: 100 },
            },
          },
          matchedSkills: { type: 'array', items: { type: 'object', additionalProperties: true } },
          matchingSkills: { type: 'array', items: { type: 'string' } },
          missingSkills: { type: 'array', items: { type: 'string' } },
          strengths: { type: 'array', items: { type: 'string' } },
          considerations: { type: 'array', items: { type: 'string' } },
          reasons: { type: 'array', items: { type: 'string' } },
          suggestedImprovements: { type: 'array', items: { type: 'object', additionalProperties: true } },
          disclaimer: { type: 'string' },
        },
      },
      RecommendationItem: {
        type: 'object',
        properties: {
          job: { $ref: '#/components/schemas/Job' },
          matchScore: { type: ['number', 'null'], minimum: 0, maximum: 100, example: 85 },
          rankPosition: { type: 'integer', minimum: 1, example: 1 },
          impressionId: { type: 'string', example: 'imp_a1b2c3d4e5f60708' },
          matchingMode: { type: 'string', enum: ['hybrid', 'fallback', 'cold_start'], example: 'hybrid' },
          reasons: { type: 'array', items: { type: 'string' }, maxItems: 3 },
          matchedSkills: { type: 'array', items: { type: 'string' } },
          missingSkills: { type: 'array', items: { type: 'string' } },
        },
      },
      RecommendationFeedResponse: {
        type: 'object',
        properties: {
          recommendations: {
            type: 'array',
            items: { $ref: '#/components/schemas/RecommendationItem' },
          },
          recommendationMode: { type: 'string', enum: ['personalized', 'cold_start'], example: 'personalized' },
          retrievalMode: { type: 'string', enum: ['atlas_vector_search', 'mongodb_fallback'], example: 'mongodb_fallback' },
          profileCompletionPrompt: { type: 'boolean', example: false },
          pagination: { $ref: '#/components/schemas/PaginationMeta' },
        },
      },
      RecommendationFeedbackRequest: {
        type: 'object',
        required: ['impressionId', 'rankPosition', 'action'],
        properties: {
          impressionId: { type: 'string', example: 'imp_a1b2c3d4e5f60708' },
          rankPosition: { type: 'integer', minimum: 1, maximum: 500, example: 2 },
          matchScore: { type: ['number', 'null'], minimum: 0, maximum: 100, example: 85 },
          action: { type: 'string', enum: ['click', 'save', 'apply', 'dismiss'] },
          reason: {
            type: ['string', 'null'],
            enum: ['not_relevant', 'already_applied', 'location_mismatch', 'experience_mismatch', 'not_interested', 'other', null],
          },
        },
      },
      LearningRoadmapMilestone: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          estimatedHours: { type: 'number', minimum: 0 },
          order: { type: 'integer', minimum: 1 },
          status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
        },
      },
      LearningRoadmapSkill: {
        type: 'object',
        properties: {
          skillSlug: { type: 'string', example: 'react' },
          canonicalName: { type: 'string', example: 'React' },
          category: { type: 'string', example: 'Frontend Development' },
          priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
          priorityScore: { type: 'number', minimum: 0, maximum: 100 },
          isMandatory: { type: 'boolean' },
          isPrerequisite: { type: 'boolean' },
          demandFrequency: { type: ['number', 'null'], minimum: 0, maximum: 100 },
          jobsRequiringCount: { type: 'integer', minimum: 0 },
          estHours: { type: 'number', minimum: 0 },
          status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
          syncedToProfile: { type: 'boolean' },
          prerequisites: { type: 'array', items: { type: 'string' } },
          milestones: {
            type: 'array',
            items: { $ref: '#/components/schemas/LearningRoadmapMilestone' },
          },
        },
      },
      LearningRoadmap: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          userId: { type: 'string' },
          mode: { type: 'string', enum: ['job', 'role'] },
          targetJobId: { type: ['string', 'null'] },
          targetJobTitle: { type: ['string', 'null'] },
          targetRole: { type: ['string', 'null'] },
          jobsAnalyzedCount: { type: 'integer', minimum: 0 },
          coveragePercent: { type: 'number', minimum: 0, maximum: 100 },
          matchedMandatorySkills: { type: 'array', items: { type: 'string' } },
          missingMandatorySkills: { type: 'array', items: { type: 'string' } },
          matchedPreferredSkills: { type: 'array', items: { type: 'string' } },
          missingPreferredSkills: { type: 'array', items: { type: 'string' } },
          totalEstimatedHours: { type: 'number', minimum: 0 },
          unresolvedDependencies: { type: 'array', items: { type: 'string' } },
          missingSkills: {
            type: 'array',
            items: { $ref: '#/components/schemas/LearningRoadmapSkill' },
          },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      UpdateRoadmapSkillRequest: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
          syncToProfile: { type: 'boolean', default: false },
        },
      },
    },
    responses: {
      BadRequest: {
        description: 'Bad Request — invalid request body, query parameters, or file format. Fix input before retrying.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              success: false,
              code: 'VALIDATION_ERROR',
              message: 'Please enter a valid email address',
              errors: [{ field: 'email', message: 'Please enter a valid email address' }],
            },
          },
        },
      },
      Unauthorized: {
        description: 'Unauthorized — missing, expired, invalid, or revoked authentication token. Re-authenticate or refresh token before retrying.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              success: false,
              code: 'UNAUTHORIZED',
              message: 'Authentication required. Please log in.',
            },
          },
        },
      },
      Forbidden: {
        description: 'Forbidden — insufficient role permissions, ownership violation, suspended account, or missing/invalid CSRF token.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              success: false,
              code: 'FORBIDDEN',
              message: 'You do not have permission to perform this action.',
            },
          },
        },
      },
      NotFound: {
        description: 'Not Found — requested resource or endpoint does not exist.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              success: false,
              code: 'NOT_FOUND',
              message: 'Requested resource was not found.',
            },
          },
        },
      },
      Conflict: {
        description: 'Conflict — duplicate resource (e.g., email already registered or duplicate job application). Do not retry with identical state.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              success: false,
              code: 'CONFLICT',
              message: 'A conflicting resource already exists.',
            },
          },
        },
      },
      TooManyRequests: {
        description: 'Too Many Requests — rate limit exceeded. Wait for RateLimit-Reset before retrying.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              success: false,
              code: 'RATE_LIMIT_EXCEEDED',
              message: 'Too many requests. Please try again later.',
            },
          },
        },
      },
      InternalServerError: {
        description: 'Internal Server Error — unexpected server failure (no stack traces or secrets exposed in production).',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              success: false,
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Internal Server Error. Please contact support.',
            },
          },
        },
      },
    },
  },
}

const swaggerOptions = {
  definition: swaggerDefinition,
  apis: [
    path.resolve(__dirname, '..', 'app.js').replace(/\\/g, '/'),
    path.resolve(__dirname, '..', 'routes', '*.routes.js').replace(/\\/g, '/'),
  ],
}

export function buildOpenApiSpec() {
  return swaggerJsdoc(swaggerOptions)
}

export const swaggerUiOptions = {
  explorer: true,
  customSiteTitle: 'SkillBridge API Documentation (OpenAPI 3.1)',
  swaggerOptions: {
    persistAuthorization: true,
    displayRequestDuration: true,
    docExpansion: 'list',
    filter: true,
  },
}
