import 'dotenv/config'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import swaggerUi from 'swagger-ui-express'
import { isDatabaseConnected, getConnectionState } from './config/database.js'
import { buildOpenApiSpec, isApiDocsEnabled, swaggerUiOptions } from './config/swagger.js'
import { ensureCsrfCookie, verifyCsrf } from './middleware/csrf.middleware.js'

import authRoutes from './routes/auth.routes.js'
import studentRoutes from './routes/student.routes.js'
import jobRoutes from './routes/job.routes.js'
import applicationRoutes from './routes/application.routes.js'
import recruiterRoutes from './routes/recruiter.routes.js'
import adminRoutes from './routes/admin.routes.js'
import notificationRoutes from './routes/notification.routes.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const CLIENT_DIST_PATH = path.resolve(__dirname, '..', '..', 'dist')
const CLIENT_INDEX_HTML = path.join(CLIENT_DIST_PATH, 'index.html')

const app = express()

// ==========================================
// 1. EXPRESS PROXY CONFIGURATION (RENDER)
// ==========================================

// Render acts as 1 reverse proxy in front of the application
app.set('trust proxy', 1)

// ==========================================
// 2. CORS & CSP ORIGINS NORMALIZATION
// ==========================================

const configuredFrontendOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean)

const devOrigins = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
]

const allowedOrigins = [
  ...configuredFrontendOrigins,
  ...(process.env.NODE_ENV !== 'production' ? devOrigins : []),
]

// ==========================================
// 3. SECURITY HEADERS (HELMET + CSP)
// ==========================================

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://res.cloudinary.com',
          'https://images.unsplash.com',
        ],
        connectSrc: [
          "'self'",
          ...configuredFrontendOrigins,
        ],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: {
      policy: 'cross-origin',
    },
  })
)

// ==========================================
// 4. CORS CONFIGURATION
// ==========================================

const corsOptions = {
  origin: function (origin, callback) {
    // Same-origin or non-browser requests have no Origin header
    if (!origin) {
      return callback(null, true)
    }

    const normalized = origin.trim().replace(/\/+$/, '')

    if (allowedOrigins.includes(normalized)) {
      return callback(null, true)
    }

    // Allow local development origins in non-production
    if (process.env.NODE_ENV !== 'production') {
      const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)
      if (isLocal) {
        return callback(null, true)
      }
    }

    console.warn(`[CORS] Rejected unconfigured origin: ${origin}`)
    return callback(null, false)
  },

  credentials: true,

  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'Accept',
    'Origin',
    'X-CSRF-Token',
  ],

  exposedHeaders: [
    'RateLimit-Limit',
    'RateLimit-Remaining',
    'RateLimit-Reset',
  ],

  maxAge: 86400,
}

app.use(cors(corsOptions))
app.options('*', cors(corsOptions))

// ==========================================
// 5. BODY PARSING & COOKIES
// ==========================================

app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ extended: true, limit: '2mb' }))
app.use(cookieParser())
app.use('/api', ensureCsrfCookie)
app.use('/api', verifyCsrf)

// ==========================================
// 6. RATE LIMITING (RENDER COMPATIBLE)
// ==========================================

const safeRateLimitOptions = {
  standardHeaders: true,
  legacyHeaders: false,
  validate: {
    trustProxy: false,
    xForwardedForHeader: false,
  },
}

// General API limiter
const generalLimiter = rateLimit({
  ...safeRateLimitOptions,
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many requests. Please try again later.',
  },
})

// Authentication limiter
const authLimiter = rateLimit({
  ...safeRateLimitOptions,
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: {
    success: false,
    code: 'AUTH_RATE_LIMIT_EXCEEDED',
    message: 'Too many authentication attempts. Please try again later.',
  },
})

app.use('/api', generalLimiter)
app.use('/api/auth/login', authLimiter)
app.use('/api/auth/register', authLimiter)

// ==========================================
// 7. HEALTH CHECK & API DOCUMENTATION
// ==========================================

/**
 * @openapi
 * /api/health:
 *   get:
 *     operationId: getServiceHealth
 *     tags: [Health]
 *     summary: Check backend liveness and MongoDB connectivity
 *     description: Returns service health status and MongoDB connection state. In production, returns HTTP 503 if MongoDB Atlas is disconnected.
 *     x-required-role: public
 *     security: []
 *     responses:
 *       '200':
 *         description: Service is healthy.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HealthResponse'
 *       '503':
 *         description: Service is unhealthy (MongoDB disconnected in production).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/HealthResponse'
 */
app.get('/api/health', (req, res) => {
  const isConnected = isDatabaseConnected()
  const dbState = getConnectionState()
  const isProduction = process.env.NODE_ENV === 'production'

  // In production, MongoDB Atlas must be healthy. If disconnected, signal failure to Render health check
  if (isProduction && !isConnected) {
    return res.status(503).json({
      success: false,
      status: 'unhealthy',
      database: dbState,
      service: 'SkillBridge Unified Single-Service Server',
      environment: process.env.NODE_ENV,
      timestamp: new Date().toISOString(),
    })
  }

  res.status(200).json({
    success: true,
    status: 'healthy',
    database: isConnected ? 'connected' : (isProduction ? 'unhealthy' : 'local_store_dev'),
    service: 'SkillBridge Unified Single-Service Server',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
  })
})

// ==========================================
// 8. API ROUTES
// ==========================================

// Authentication
app.use('/api/auth', authRoutes)

// Student
app.use('/api/student', studentRoutes)

// Jobs
app.use('/api/jobs', jobRoutes)

// Applications
app.use('/api/applications', applicationRoutes)

// Recruiter
app.use('/api/recruiter', recruiterRoutes)

// Admin
app.use('/api/admin', adminRoutes)

// Notifications
app.use('/api/notifications', notificationRoutes)

// ==========================================
// 8.5. OPENAPI 3.1 SPECIFICATION & SWAGGER UI
// ==========================================

const openApiSpec = buildOpenApiSpec()

const apiDocsGate = (req, res, next) => {
  if (!isApiDocsEnabled()) {
    return res.status(404).json({
      success: false,
      code: 'NOT_FOUND',
      message: `API endpoint '${req.originalUrl}' not found`,
    })
  }
  return next()
}

// Route-scoped CSP for Swagger UI only (global Helmet CSP remains unchanged)
const swaggerCspMiddleware = helmet.contentSecurityPolicy({
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'unsafe-inline'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:', 'https://validator.swagger.io'],
    connectSrc: ["'self'", ...configuredFrontendOrigins],
    fontSrc: ["'self'", 'data:'],
    objectSrc: ["'none'"],
    frameSrc: ["'none'"],
  },
})

app.get('/api/docs.json', apiDocsGate, (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.status(200).json(openApiSpec)
})

app.use(
  '/api/docs',
  apiDocsGate,
  swaggerCspMiddleware,
  swaggerUi.serve,
  swaggerUi.setup(openApiSpec, swaggerUiOptions)
)

// ==========================================
// 9. API 404 HANDLER (NEVER FALLS TO HTML)
// ==========================================

app.use('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: `API endpoint '${req.originalUrl}' not found`,
  })
})

// ==========================================
// 10. FRONTEND STATIC ASSETS & SPA ROUTING
// ==========================================

if (fs.existsSync(CLIENT_DIST_PATH)) {
  // Serve production build static files (JS, CSS, images, icons)
  app.use(express.static(CLIENT_DIST_PATH))

  // React Router SPA fallback for all non-API web routes
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next()
    }
    res.sendFile(CLIENT_INDEX_HTML)
  })
}

// ==========================================
// 11. GLOBAL ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {
  const isProduction = process.env.NODE_ENV === 'production'

  let statusCode = err.statusCode || err.status || 500
  let message = err.message || 'Internal Server Error. Please contact support.'
  let code = err.code

  // Normalize common Mongoose errors into clean operational responses
  if (err.name === 'ValidationError') {
    statusCode = 400
    code = code || 'VALIDATION_ERROR'
    const firstIssue = Object.values(err.errors || {})[0]
    message = firstIssue?.message || 'Validation failed.'
  } else if (err.name === 'CastError') {
    statusCode = 400
    code = code || 'INVALID_IDENTIFIER'
    message = 'Invalid resource identifier provided.'
  } else if (err.code === 11000) {
    statusCode = 409
    code = 'DUPLICATE_RESOURCE'
    message = 'A record with these unique details already exists.'
  }

  if (statusCode >= 500) {
    console.error(`[Server Error ${statusCode}]`, err.message || err)

    if (!isProduction && err.stack) {
      console.error(err.stack)
    }
  }

  const responseBody = {
    success: false,
    message:
      statusCode >= 500 && !err.isOperational
        ? 'Internal Server Error. Please contact support.'
        : message,
    code:
      code ||
      (statusCode === 403
        ? 'FORBIDDEN'
        : statusCode === 401
          ? 'UNAUTHORIZED'
          : statusCode === 404
            ? 'RESOURCE_NOT_FOUND'
            : undefined),
  }

  if (err.details && statusCode < 500) {
    responseBody.details = err.details
  }

  res.status(statusCode).json(responseBody)
})

// ==========================================
// 12. EXPORT APPLICATION
// ==========================================

export default app
