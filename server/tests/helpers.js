import request from 'supertest'
import bcrypt from 'bcryptjs'
import app from '../src/app.js'
import { User } from '../src/models/User.js'
import { signAccessToken } from '../src/config/jwt.js'

let counter = 0

export function uniqueEmail(prefix = 'user') {
  counter += 1
  return `${prefix}.${Date.now()}.${counter}@skillbridge-test.io`
}

export function extractCookieValue(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null
  const prefix = `${cookieName}=`
  const match = setCookieHeaders.find((c) => c.startsWith(prefix))
  if (!match) return null
  return match.slice(prefix.length).split(';')[0]
}

export async function registerStudent(overrides = {}) {
  const email = overrides.email || uniqueEmail('student')
  const password = overrides.password || 'StudentPass123!'
  const payload = {
    fullName: overrides.fullName || 'Test Student',
    email,
    password,
    confirmPassword: overrides.confirmPassword || password,
    role: 'student',
    terms: true,
    ...overrides,
  }
  const res = await request(app).post('/api/auth/register').send(payload)
  return {
    res,
    user: res.body.user,
    token: res.body.token,
    email,
    password,
    cookies: res.headers['set-cookie'] || [],
    csrfToken: extractCookieValue(res.headers['set-cookie'], 'skillbridge_csrf'),
    refreshCookie: extractCookieValue(res.headers['set-cookie'], 'refreshToken'),
  }
}

export async function registerRecruiter(overrides = {}) {
  const email = overrides.email || uniqueEmail('recruiter')
  const password = overrides.password || 'RecruiterPass123!'
  const payload = {
    fullName: overrides.fullName || 'Test Recruiter',
    email,
    password,
    confirmPassword: overrides.confirmPassword || password,
    role: 'recruiter',
    companyName: overrides.companyName || 'Acme Cloud Corp',
    terms: true,
    ...overrides,
  }
  const res = await request(app).post('/api/auth/register').send(payload)
  return {
    res,
    user: res.body.user,
    token: res.body.token,
    email,
    password,
    cookies: res.headers['set-cookie'] || [],
    csrfToken: extractCookieValue(res.headers['set-cookie'], 'skillbridge_csrf'),
    refreshCookie: extractCookieValue(res.headers['set-cookie'], 'refreshToken'),
  }
}

export async function createAdminUser(overrides = {}) {
  const email = overrides.email || uniqueEmail('admin')
  const password = overrides.password || 'AdminSecure123!'
  const passwordHash = await bcrypt.hash(password, 8)
  const id = overrides.id || `usr-admin-${Date.now()}-${++counter}`

  const user = await User.create({
    id,
    fullName: overrides.fullName || 'Platform Admin',
    email,
    passwordHash,
    role: 'admin',
    status: 'Active',
    isVerified: true,
    emailVerifiedAt: new Date(),
  })

  const token = signAccessToken({
    id: user.id,
    email: user.email,
    role: 'admin',
    fullName: user.fullName,
  })

  return { user, token, email, password }
}

export async function createRecruiterJob(recruiterToken, overrides = {}) {
  const payload = {
    title: overrides.title || 'Full-Stack Software Engineer',
    description:
      overrides.description ||
      'Build scalable React and Node.js microservices on MongoDB Atlas with automated CI/CD.',
    type: overrides.type || 'Full-time',
    location: overrides.location || 'Bengaluru',
    arrangement: overrides.arrangement || 'Hybrid',
    experience: overrides.experience || '0-2 years',
    stipend: overrides.stipend || '₹14–18 LPA',
    minSalary: overrides.minSalary ?? 1400000,
    maxSalary: overrides.maxSalary ?? 1800000,
    skills: overrides.skills || ['React', 'Node.js', 'MongoDB'],
    status: overrides.status || 'Active',
    ...overrides,
  }
  const res = await request(app)
    .post('/api/recruiter/jobs')
    .set('Authorization', `Bearer ${recruiterToken}`)
    .send(payload)
  return { res, job: res.body.data || res.body.job }
}
