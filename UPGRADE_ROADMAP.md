# SkillBridge — Master Engineering Upgrade Roadmap

> **Document Purpose:** Master implementation-ready blueprint for evolving **SkillBridge – Career & Recruitment Management Platform** from its current production baseline into an intelligent, scalable, real-time, enterprise-grade recruitment and career management platform.
>
> **Conventions:** All existing file paths, models, routes, and services referenced in this document are verified against the current codebase. Proposed artifacts are explicitly labeled **`NEW`** or **`MODIFIED`**.

---

## Table of Contents

- [A. Project Baseline](#a-project-baseline)
- [B. Feature Gap Analysis](#b-feature-gap-analysis)
- [C. Dependency Map](#c-dependency-map)
- [D. Technology Stack Evolution](#d-technology-stack-evolution)
- [E. Database Evolution Plan](#e-database-evolution-plan)
- [Phase 1: Foundation, Security and Production Readiness](#phase-1-foundation-security-and-production-readiness)
  - [1.1 Existing Codebase Audit and Technical Debt Resolution](#11-existing-codebase-audit-and-technical-debt-resolution)
  - [1.2 Authentication and Security Hardening](#12-authentication-and-security-hardening)
  - [1.3 Database Optimization](#13-database-optimization)
  - [1.4 API Documentation](#14-api-documentation)
  - [1.5 Advanced Testing](#15-advanced-testing)
  - [1.6 Production Deployment Improvements](#16-production-deployment-improvements)
- [Phase 2: Intelligent Resume Processing and Job Recommendations](#phase-2-intelligent-resume-processing-and-job-recommendations)
  - [2.1 AI-Powered Resume Parsing](#21-ai-powered-resume-parsing)
  - [2.2 Candidate Profile Intelligence](#22-candidate-profile-intelligence)
  - [2.3 Skill Taxonomy and Normalization](#23-skill-taxonomy-and-normalization)
  - [2.4 Semantic Job Matching](#24-semantic-job-matching)
  - [2.5 Personalized Job Recommendation Engine](#25-personalized-job-recommendation-engine)
  - [2.6 Skill Gap Analysis](#26-skill-gap-analysis)
  - [2.7 Recommendation Evaluation](#27-recommendation-evaluation)
- [Phase 3: Advanced Applicant Tracking System (ATS)](#phase-3-advanced-applicant-tracking-system-ats)
  - [3.1 Advanced Recruitment Pipeline](#31-advanced-recruitment-pipeline)
  - [3.2 Configurable Hiring Stages](#32-configurable-hiring-stages)
  - [3.3 Kanban Recruitment Board](#33-kanban-recruitment-board)
  - [3.4 Assessment Management](#34-assessment-management)
  - [3.5 Advanced Interview Management](#35-advanced-interview-management)
  - [3.6 Recruitment Automation](#36-recruitment-automation)
  - [3.7 Candidate History and Audit Trail](#37-candidate-history-and-audit-trail)
- [Phase 4: AI Career Assistant and Intelligent Recruiter Tools](#phase-4-ai-career-assistant-and-intelligent-recruiter-tools)
  - [4.1 AI Career Assistant](#41-ai-career-assistant)
  - [4.2 AI Resume Improvement](#42-ai-resume-improvement)
  - [4.3 AI Interview Preparation](#43-ai-interview-preparation)
  - [4.4 AI Mock Interview System](#44-ai-mock-interview-system)
  - [4.5 AI-Assisted Candidate Ranking](#45-ai-assisted-candidate-ranking)
  - [4.6 AI Job Description Analyzer](#46-ai-job-description-analyzer)
  - [4.7 LLM Integration Architecture](#47-llm-integration-architecture)
- [Phase 5: Backend Scalability, Real-Time Features and Performance](#phase-5-backend-scalability-real-time-features-and-performance)
  - [5.1 Redis Integration](#51-redis-integration)
  - [5.2 Background Job Processing](#52-background-job-processing)
  - [5.3 Real-Time Notification System](#53-real-time-notification-system)
  - [5.4 Messaging System](#54-messaging-system)
  - [5.5 Advanced Search and Filtering](#55-advanced-search-and-filtering)
  - [5.6 Advanced Analytics and Business Intelligence](#56-advanced-analytics-and-business-intelligence)
  - [5.7 Performance Optimization](#57-performance-optimization)
- [Phase 6: Final Polish, Observability and Professional Presentation](#phase-6-final-polish-observability-and-professional-presentation)
  - [6.1 UI/UX Improvements](#61-uiux-improvements)
  - [6.2 Observability](#62-observability)
  - [6.3 Advanced Testing](#63-advanced-testing)
  - [6.4 CI/CD Improvements](#64-cicd-improvements)
  - [6.5 Documentation](#65-documentation)
  - [6.6 Project Demonstration](#66-project-demonstration)
  - [6.7 Final Resume Optimization](#67-final-resume-optimization)
- [F. API Evolution Plan](#f-api-evolution-plan)
- [G. Security and Privacy Considerations](#g-security-and-privacy-considerations)
- [H. Risk and Complexity Assessment](#h-risk-and-complexity-assessment)
- [I. Progress Tracking](#i-progress-tracking)
- [J. Final Project Vision](#j-final-project-vision)
- [K. Recommended Implementation Order](#k-recommended-implementation-order)

---

## A. Project Baseline

### 1. Existing Architecture
SkillBridge is a monorepo full-stack web application deployed as a **Single-Service Render Web Service**:
- **Frontend (Repository Root `src/`):** Single-page React 19 application bundled with Vite 8 and Tailwind CSS v4. In production, compiled assets in `dist/` are served directly by the Express server, and all API calls resolve to relative `/api` via `src/services/apiClient.js`.
- **Backend (`server/`):** Node.js (ESM) + Express 4 REST API mounted under `/api/*`, with Helmet security headers, `express-rate-limit` behind `trust proxy = 1`, CORS, cookie parsing, and Zod request validation.
- **Database:** MongoDB Atlas configured via Mongoose 9 (`server/src/config/database.js`), alongside legacy local JSON data files (`server/data/*.json`) still actively used by several store modules.

```mermaid
flowchart LR
  Browser["React 19 + Vite 8 SPA"] -->|"Same-Origin /api/* & Static Assets"| Express["Express 4 Server (server/src/app.js)"]
  Express --> Auth["JWT + Cookie + Role RBAC"]
  Express --> Routes["/api/auth, /student, /jobs, /applications, /recruiter, /admin, /notifications"]
  Routes --> Mongo["MongoDB Atlas (Mongoose Models)"]
  Routes --> LocalJSON["Legacy JSON Stores (server/data/*.json)"]
  Routes --> Resend["Resend Email API (Fetch)"]
  Routes --> Cloudinary["Cloudinary Destroy API (Fetch)"]
```

### 2. Current Technology Stack
| Layer | Current Technologies (Verified from `package.json` & `server/package.json`) |
| :--- | :--- |
| **Frontend Core** | React `19.3.1`, React DOM `19.3.1`, React Router DOM `7.18.5`, Vite `8.3.5` |
| **Styling & UI** | Tailwind CSS `4.3.3` (`@tailwindcss/vite`), `lucide-react` `1.66.0`, `clsx`, `tailwind-merge` |
| **Charts & HTTP** | Recharts `3.10.1`, Axios `1.21.0` |
| **Backend Core** | Node.js 22.x (ESM), Express `4.22.1`, Mongoose `9.12.0`, Zod `4.6.7` |
| **Security** | `bcryptjs` `3.0.3`, `jsonwebtoken` `9.0.3`, `helmet` `8.3.0`, `cors` `2.8.6`, `cookie-parser` `1.4.7`, `express-rate-limit` `8.7.2` |
| **Testing & Lint** | Vitest `5.0.5`, `@testing-library/react` `16.3.3`, `jsdom` `30.1.3`, Supertest `7.3.1`, ESLint `10.13.0` |
| **CI/CD & Hosting** | GitHub Actions (`.github/workflows/ci.yml`), Render Blueprint (`render.yaml`) |

### 3. Existing Functionality Inventory

#### Fully Implemented Features
- **Role-Based Authentication & Session Flow:** Registration, login, logout, current-user (`/api/auth/me`), and permanent account deletion (`DELETE /api/auth/account`) with password + confirmation phrase verification (`server/src/controllers/auth.controller.js`, `src/context/AuthContext.jsx`).
- **Role-Based Workspaces & Route Isolation:** Protected routes (`src/routes/ProtectedRoute.jsx`, `src/routes/AppRoutes.jsx`) and server-side `requireRole()` middleware across Student, Recruiter, and Admin workspaces.
- **Lazy Loading & Bundle Splitting:** All 20+ page components use `React.lazy()` + `Suspense` in `src/routes/AppRoutes.jsx`, and `vite.config.js` splits vendor bundles (`vendor-charts`, `vendor-icons`, `vendor-router`, `vendor-react`, `vendor-axios`) with all chunks < 500 kB.
- **Job Discovery & Filtering:** Search, location, job type, work arrangement, experience, salary, sorting, and pagination (`src/pages/student/StudentJobs.jsx`, `server/src/controllers/job.controller.js`).
- **Rule-Based Skill Matching:** Deterministic keyword overlap with synonym normalization and transparent calculation breakdown (`server/src/utils/skillMatcher.js`, `src/components/jobs/SkillMatchWidget.jsx`).
- **Student Application Lifecycle:** Apply to jobs with duplicate prevention, view application details and timeline, withdraw applications, bookmark/save jobs (`src/pages/student/StudentApplications.jsx`, `src/pages/student/StudentSavedJobs.jsx`).
- **Recruiter Job & Candidate Management:** Create/edit/publish/close/delete jobs, view applicants, update stages (`Applied`, `Shortlisted`, `Interview`, `Rejected`, `Hired`), schedule single interviews, add candidate notes (`src/pages/recruiter/RecruiterJobs.jsx`, `src/pages/recruiter/RecruiterCandidates.jsx`).
- **Admin Moderation & Governance:** User list with suspend/activate actions, job moderation (approve/remove), platform settings (`AdminSettings`), and audit log viewer (`src/pages/admin/*`, `server/src/controllers/admin.controller.js`).
- **Theme System & Design Tokens:** Light/dark mode toggle with `localStorage` persistence and inline flash-prevention script in `index.html`.

#### Partially Implemented Features
- **MongoDB Persistence Across Stores:** Mongoose models exist for all 8 core entities (`User`, `StudentProfile`, `RecruiterProfile`, `Job`, `Application`, `Notification`, `AuditLog`, `AdminSettings`), and `userStore.js`, `notificationStore.js`, and `auditLogger.js` integrate with MongoDB. However, **`studentStore.js`, `jobStore.js`, `recruiterStore.js`, `adminStore.js`, and `analyticsStore.js` still read and write synchronously to `server/data/*.json`**, bypassing MongoDB collections at runtime.
- **Cloudinary Integration:** `server/src/services/cloudinaryService.js` implements remote file deletion (`deleteFile`, `cleanupUserFiles`) via Cloudinary's REST destroy API, **but `uploadResume` in `server/src/controllers/student.controller.js` does not upload real binary files to Cloudinary**—it generates a synthetic URL string and accepts JSON payload metadata.
- **Token Revocation:** `server/src/services/tokenBlacklist.js` revokes JWTs on logout, **but uses an in-memory `Set`** that resets on server restart and cannot synchronize across multiple instances.
- **Notifications:** Persisted notifications with read/unread state exist (`server/src/routes/notification.routes.js`), **but delivery relies on 30-second HTTP polling** in `src/components/notifications/NotificationDropdown.jsx`.
- **Analytics:** Role-specific dashboards exist (`StudentAnalytics.jsx`, `RecruiterAnalytics.jsx`, `AdminReports.jsx`), **but `server/src/db/analyticsStore.js` computes metrics synchronously from local JSON files** rather than MongoDB aggregation pipelines, and lacks date-range filters and CSV exports.
- **Email Delivery:** `server/src/services/emailService.js` integrates with Resend REST API with 5-minute in-memory deduplication, **but logs sent emails to `server/data/sentEmails.json`** and executes inline (fire-and-forget) rather than through a durable background queue.

#### Placeholder, Mock, or Incomplete Implementations
- **Password Reset (`src/pages/public/ForgotPasswordPage.jsx`):** Frontend-only mock using `setTimeout(..., 400)`. No backend endpoints, reset tokens, or email templates exist.
- **Email Verification:** `User.isVerified` field exists in `server/src/models/User.js` (default `false`), but no verification token generation, verification email, or `/api/auth/verify-email` flow is implemented.
- **Refresh Tokens & Session Management:** Only a single 7-day access JWT is issued (`server/src/config/jwt.js`). No refresh token rotation or multi-device session tracking exists.
- **AI & ML Capabilities:** None. `skillMatcher.js` explicitly states `isAI: false`. No resume text extraction, embeddings, LLM provider, career assistant, or mock interview features exist.
- **Messaging & Assessments:** No student-recruiter chat or candidate assessment modules exist.

#### Identified Technical Debt & Potential Bugs
1. **Sync JSON Store Reliance:** `studentStore.js`, `jobStore.js`, `recruiterStore.js`, `adminStore.js`, and `analyticsStore.js` depend on `fs.readFileSync`/`fs.writeFileSync` against `server/data/*.json`, which is ephemeral on Render and fails horizontal scaling.
2. **Login Dispatches Registration Email:** `server/src/controllers/auth.controller.js` (`login()`) calls `emailService.sendRegistrationConfirmation(...)` on every login (mitigated only by 5-minute deduplication).
3. **`sessionStorage` Token Mismatch:** `src/context/AuthContext.jsx` writes tokens to `sessionStorage` when `rememberMe` is `false`, while `src/services/apiClient.js` only reads `localStorage.getItem('skillbridge_token')`.
4. **Hardcoded Dev Seed Credentials in `userStore.js`:** `DEFAULT_PASSWORD_HASH` (`password123`) and `ADMIN_PASSWORD_HASH` (`admin123`) are computed via `bcrypt.hashSync` at module load time in `server/src/db/userStore.js`, adding startup latency and keeping dev hashes in production code paths.
5. **Stage Naming Inconsistency:** `Application.js` schema uses `['Applied', 'Shortlisted', 'Interview', 'Rejected', 'Withdrawn', 'Hired']`, whereas `RecruiterCandidates.jsx` and `analyticsStore.js` reference `'in-review'` and `'offer'`.
6. **Dead / Wrapper Code:** `src/components/shared/DevRoleSwitcher.jsx` is a 1-line re-export wrapper, and `RecruiterSettings` route in `AppRoutes.jsx` reuses `StudentSettings`.
7. **No OpenAPI / Swagger Documentation, No E2E Tests, No Structured Logging or APM.**

### 4. Existing Testing Infrastructure
- **Frontend:** 5 Vitest test files (`src/tests/*.test.jsx`) with 31 passing tests using mocked Axios services (`src/tests/mocks/mockData.js`) and React Testing Library.
- **Backend:** 16 custom Node.js integration test scripts (`server/test_*.js`) plus 1 Vitest + Supertest suite (`server/tests/backend.test.js`, 35 tests).
- **CI/CD:** `.github/workflows/ci.yml` runs `frontend-ci` (ESLint, Vitest, Vite build), `backend-ci` (16 scripts + Vitest), and `deployment-readiness` (dist artifact check) on Node 22.x.

---

## B. Feature Gap Analysis

| Feature | Current State | Proposed State | Required Upgrade |
| :--- | :--- | :--- | :--- |
| **Data Persistence** | Partially implemented (3 stores use Mongoose; 5 stores use local JSON) | 100% async MongoDB Atlas via Mongoose with transactions & indexes | Phase 1.1, 1.3 |
| **Authentication & Sessions** | Implemented (Single 7d JWT + cookie; in-memory blacklist) | Short-lived access JWT + rotating refresh tokens, persistent revocation, email verification, password reset | Phase 1.2 |
| **File / Resume Uploads** | Placeholder (synthetic Cloudinary URL; JSON metadata only) | Multipart streaming (`multer`), magic-byte validation, real signed Cloudinary upload & private signed download URLs | Phase 1.2 |
| **API Documentation** | Missing | Full OpenAPI 3.1 spec + interactive Swagger UI at `/api/docs` | Phase 1.4 |
| **Resume Parsing** | Missing | Automated PDF/DOCX text extraction + LLM structured JSON parsing with human-in-the-loop verification | Phase 2.1, 2.2 |
| **Skill Matching & Taxonomy** | Implemented (rule-based synonym map in `skillMatcher.js`) | Hierarchical MongoDB skill taxonomy + vector embeddings + cosine similarity + multi-factor ranking | Phase 2.3, 2.4, 2.5 |
| **Skill Gap & Learning Roadmap** | Partially implemented (static `SKILL_RECOMMENDATIONS` dictionary) | Dynamic gap analysis with prioritized learning roadmaps & evaluation metrics (Precision@K, Recall@K) | Phase 2.6, 2.7 |
| **Recruitment Pipeline (ATS)** | Partially implemented (5 fixed stages, list view, single interview) | 8+ configurable stages per job, drag-and-drop Kanban board, bulk actions, assessments, multi-round interviews, automation | Phase 3.1 – 3.7 |
| **AI Career & Recruiter Tools** | Missing | Profile-aware AI Career Assistant, Resume Improver, Interview Prep, Mock Interviews, Explainable Candidate Ranking, JD Analyzer | Phase 4.1 – 4.7 |
| **Caching & Async Queues** | Missing (inline emails, no caching) | Redis cache-aside layer + BullMQ background workers for emails, parsing, reminders, reports | Phase 5.1, 5.2 |
| **Real-Time Notifications & Chat** | Partially implemented (30s polling notifications; no messaging) | Authenticated Socket.IO real-time notifications + persistent Student–Recruiter messaging | Phase 5.3, 5.4 |
| **Search & Analytics BI** | Partially implemented (in-memory JSON filtering & counts) | MongoDB Atlas Search / text indexes + aggregation pipelines, hiring funnels, time-to-hire, date filters, CSV export | Phase 5.5, 5.6 |
| **Frontend Performance** | Partially implemented (`React.lazy` & `manualChunks` exist) | Route prefetching, virtualized lists, image optimization, API compression & pagination | Phase 5.7 |
| **Observability, E2E & Load Testing** | Missing | Pino structured logs, Sentry APM, correlation IDs, Playwright E2E, k6 load testing, staging CI/CD | Phase 6.1 – 6.7 |

---

## C. Dependency Map

```mermaid
flowchart TD
  P1_1["1.1 Audit & Tech Debt"] --> P1_2["1.2 Auth & Security Hardening"]
  P1_1 --> P1_3["1.3 Database Optimization"]
  P1_2 --> P1_4["1.4 API Documentation"]
  P1_3 --> P1_4
  P1_2 --> P1_5["1.5 Advanced Testing"]
  P1_3 --> P1_5
  P1_5 --> P1_6["1.6 Production Deployment"]

  P1_3 --> P2_3["2.3 Skill Taxonomy"]
  P1_2 --> P2_1["2.1 AI Resume Parsing"]
  P2_1 --> P2_2["2.2 Candidate Profile Intelligence"]
  P2_3 --> P2_2
  P2_2 --> P2_4["2.4 Semantic Job Matching"]
  P2_3 --> P2_4
  P2_4 --> P2_5["2.5 Job Recommendation Engine"]
  P2_3 --> P2_6["2.6 Skill Gap Analysis"]
  P2_4 --> P2_6
  P2_5 --> P2_7["2.7 Recommendation Evaluation"]

  P1_3 --> P3_1["3.1 Advanced Pipeline"]
  P3_1 --> P3_2["3.2 Configurable Stages"]
  P3_2 --> P3_3["3.3 Kanban Board"]
  P3_1 --> P3_4["3.4 Assessments"]
  P3_1 --> P3_5["3.5 Multi-Round Interviews"]
  P3_1 --> P3_6["3.6 Recruitment Automation"]
  P3_1 --> P3_7["3.7 Audit Trail"]

  P1_6 --> P4_7["4.7 LLM Integration Architecture"]
  P4_7 --> P4_1["4.1 AI Career Assistant"]
  P2_1 --> P4_2["4.2 AI Resume Improvement"]
  P4_7 --> P4_2
  P4_7 --> P4_3["4.3 AI Interview Prep"]
  P4_3 --> P4_4["4.4 AI Mock Interviews"]
  P2_4 --> P4_5["4.5 AI Candidate Ranking"]
  P4_7 --> P4_5
  P4_7 --> P4_6["4.6 AI JD Analyzer"]

  P1_3 --> P5_1["5.1 Redis Integration"]
  P5_1 --> P5_2["5.2 BullMQ Job Queues"]
  P5_1 --> P5_3["5.3 Socket.IO Notifications"]
  P5_3 --> P5_4["5.4 Messaging System"]
  P1_3 --> P5_5["5.5 Advanced Search"]
  P3_1 --> P5_6["5.6 BI Analytics"]
  P5_1 --> P5_7["5.7 Performance Optimization"]

  P5_7 --> P6_1["6.1 UI/UX Polish"]
  P1_6 --> P6_2["6.2 Observability"]
  P6_1 --> P6_3["6.3 E2E & Load Testing"]
  P6_2 --> P6_4["6.4 CI/CD Improvements"]
  P6_3 --> P6_4
  P6_4 --> P6_5["6.5 Documentation"]
  P6_5 --> P6_6["6.6 Project Demonstration"]
  P6_6 --> P6_7["6.7 Resume Optimization"]
```

---

## D. Technology Stack Evolution

| Technology | Current Usage | Proposed Usage | Reason |
| :--- | :--- | :--- | :--- |
| **MongoDB Atlas + Mongoose** | Partial (3/8 stores active) | 100% primary datastore + Atlas Vector Search + Aggregation Pipelines | Eliminates ephemeral JSON files; enables ACID transactions, vector similarity, and real BI analytics |
| **Redis (`ioredis`)** | Not used | Cache-aside layer, persistent token revocation, Socket.IO adapter, BullMQ broker | Sub-millisecond caching, horizontal scaling, and reliable queue backing |
| **BullMQ** | Not used | Async job queues (emails, resume parsing, embeddings, reminders, CSV reports) | Decouples slow I/O and AI calls from HTTP request latency with retries & dead-letter queues |
| **Socket.IO** | Not used (30s HTTP polling) | Real-time notifications, Kanban live sync, student–recruiter messaging | Eliminates polling load and delivers instant UX updates |
| **Multer + `file-type` + Cloudinary SDK** | Synthetic URL generation only | Streaming uploads, magic-byte validation, signed Cloudinary storage | Fixes placeholder uploads and mitigates malicious file upload attacks |
| **LLM SDK (OpenAI / Gemini via Provider Abstraction)** | Not used | Structured JSON outputs, embeddings (`text-embedding-3-small` / `text-embedding-004`), career chat, mock interviews | Powers Phase 2 semantic matching and Phase 4 AI assistants without vendor lock-in |
| **`pdf-parse` + `mammoth`** | Not used | Deterministic text extraction from uploaded PDF and DOCX resumes | Required before LLM structured parsing and skill extraction |
| **`@dnd-kit/core` + `@dnd-kit/sortable`** | Not used | Accessible drag-and-drop Kanban board for recruiter ATS | Lightweight, React 19 compatible, keyboard-accessible DnD |
| **`swagger-jsdoc` + `swagger-ui-express`** | Not used | OpenAPI 3.1 contract specification and interactive API docs | Standardized API contract for frontend, QA, and portfolio demonstration |
| **Pino + `pino-http` + Sentry** | `console.log` / `console.error` | Structured JSON logging with request correlation IDs + real-time error/APM tracking | Production-grade debugging and latency visibility |
| **Playwright + k6** | Vitest + Supertest only | Full browser E2E tests and HTTP load/stress benchmarks | Validates real user journeys and produces measurable resume metrics |

---

## E. Database Evolution Plan

### 1. Existing Mongoose Models (`server/src/models/`)
1. **`User`** (`User.js`): `id`, `fullName`, `email` (unique), `passwordHash`, `role`, `initials`, `headline`, `companyName`, `isVerified`, `status`.
2. **`StudentProfile`** (`StudentProfile.js`): `userId` (unique), contact fields, `skills[]`, `education[]`, `experience[]`, `projects[]`, `resumes[]`, `savedJobs[]`, `profileStrength`.
3. **`RecruiterProfile`** (`RecruiterProfile.js`): `userId` (unique), `companyName`, `headline`, `location`, `website`, `companySize`, `description`, `industry`, `logo`, `isVerified`.
4. **`Job`** (`Job.js`): `id` (unique), `title`, `company`, `recruiterId`, `type`, `arrangement`, `location`, `stipend`, `minSalary`, `experience`, `description`, `requirements[]`, `skills[]`, `applicantsCount`, `shortlistedCount`, `status`, `closesOn`.
5. **`Application`** (`Application.js`): `id` (unique), `jobId`, `studentId`, `recruiterId`, `status`, `appliedAt`, `timeline[]`, `notes[]`, `interview` (single object). Compound unique index `{ studentId: 1, jobId: 1 }`.
6. **`Notification`** (`Notification.js`): `id`, `userId`, `type`, `title`, `message`, `link`, `read`, `metadata`.
7. **`AuditLog`** (`AuditLog.js`): `id`, `actorId`, `actorRole`, `action`, `targetType`, `targetId`, `ipAddress`, `metadata`, `timestamp`.
8. **`AdminSettings`** (`AdminSettings.js`): `key`, platform moderation rules.

### 2. Proposed Model Modifications (`MODIFIED`)
- **`User`:** Add `emailVerifiedAt`, `emailVerificationTokenHash`, `emailVerificationExpiresAt`, `passwordResetTokenHash`, `passwordResetExpiresAt`, `lastLoginAt`, `deletedAt` (soft-delete/archival support).
- **`StudentProfile`:** Add `certifications[]`, `normalizedSkills[]` (`{ skillId, canonicalName, category, source: 'manual'|'parsed', verified: Boolean }`), `profileEmbedding: [Number]`, `embeddingUpdatedAt`, `parsedResumeDraft` (pending verification).
- **`Job`:** Add `normalizedSkills[]`, `mandatorySkills[]`, `preferredSkills[]`, `jobEmbedding: [Number]`, `pipelineId` (ref `HiringPipeline`), `applicationDeadline: Date`, `viewCount: Number`, `isArchived: Boolean`.
- **`Application`:** Expand `status` enum / migrate to `currentStageId` + `stageKey` (`applied`, `screening`, `shortlisted`, `assessment`, `interview`, `offer`, `hired`, `rejected`, `withdrawn`), add `matchSnapshot` (`{ semanticScore, skillScore, overallScore, explanation }`), `recruiterScoreOverride`, `stageHistory[]`, `interviews[]` (array replacing single `interview`), `assessments[]`.

### 3. Proposed New Models (`NEW`)
| Model | Phase | Purpose |
| :--- | :---: | :--- |
| **`RefreshToken`** | 1.2 | Tracks hashed refresh tokens, token family IDs (reuse detection), device/IP metadata, expiry TTL index |
| **`RevokedToken`** | 1.2 | Persistent fallback for revoked access JWT `jti` values with MongoDB TTL index (paired with Redis in Phase 5) |
| **`EmailLog`** | 1.1 / 5.2 | Replaces `server/data/sentEmails.json` with persistent delivery logs, status, and idempotency keys |
| **`Skill`** | 2.3 | Canonical skill taxonomy (`canonicalName`, `slug`, `category`, `aliases[]`, `relatedSkills[]`, `parentSkillId`) |
| **`ResumeParseJob`** | 2.1 | Tracks uploaded resume parsing status, raw extracted text, structured JSON output, and verification status |
| **`RecommendationFeedback`** | 2.5 / 2.7 | Stores student impressions, clicks, saves, dismissals, and ratings for recommendation evaluation (Precision@K) |
| **`HiringPipeline`** | 3.2 | Configurable recruiter/job hiring stages (`name`, `stages[{ id, name, order, isTerminal, allowedNext }]`) |
| **`Assessment`** | 3.4 | Recruiter-created tests/assignments (`jobId`, `title`, `instructions`, `maxScore`, `deadlineDays`) |
| **`AssessmentSubmission`** | 3.4 | Candidate-assigned assessments (`applicationId`, `status`, `submissionUrl`, `score`, `feedback`, `dueAt`) |
| **`Interview`** | 3.5 | Standalone multi-round interview documents (`applicationId`, `roundNumber`, `roundName`, `interviewers[]`, `scheduledAt`, `rubricScores[]`, `status`) |
| **`AIConversation`** | 4.1 | Persisted AI career assistant chat threads (`userId`, `title`, `messages[]`, `contextSnapshot`) |
| **`MockInterviewSession`** | 4.4 | Interactive AI mock interview transcripts, target job/role, rubric evaluation, and improvement report |
| **`AIUsageLog`** | 4.7 | Per-user/per-feature LLM token usage, provider, model, latency, and estimated USD cost |
| **`Conversation` & `Message`** | 5.4 | Student–Recruiter messaging threads, participants, unread counters, and read receipts |

### 4. Target Entity-Relationship Diagram

```mermaid
erDiagram
  User ||--o| StudentProfile : "has (student)"
  User ||--o| RecruiterProfile : "has (recruiter)"
  User ||--o{ RefreshToken : "owns"
  User ||--o{ Notification : "receives"
  User ||--o{ AIConversation : "chats"
  User ||--o{ MockInterviewSession : "practices"
  RecruiterProfile ||--o{ Job : "posts"
  RecruiterProfile ||--o{ HiringPipeline : "configures"
  HiringPipeline ||--o{ Job : "governs"
  Job ||--o{ Application : "receives"
  StudentProfile ||--o{ Application : "submits"
  Application ||--o{ Interview : "schedules"
  Application ||--o{ AssessmentSubmission : "completes"
  Assessment ||--o{ AssessmentSubmission : "tracks"
  Skill ||--o{ Skill : "parent/related"
  Conversation ||--o{ Message : "contains"
  User ||--o{ Conversation : "participates"
```

### 5. Migration Strategy
1. **Zero-Downtime Backfill Scripts:** All schema additions use default values and optional fields first; idempotent migration scripts in `server/src/db/migrations/` backfill existing documents (e.g., migrating `Application.interview` object into `Interview` collection, normalizing existing `Job.skills` into `Skill` taxonomy).
2. **Eliminate Dual-Write JSON Stores:** Refactor `studentStore`, `jobStore`, `recruiterStore`, `adminStore`, and `analyticsStore` to async Mongoose operations before adding new collections.
3. **Production Index Builds:** Run a dedicated `npm --prefix server run db:indexes` script during deployment since `autoIndex: !isProduction` is enabled in `server/src/config/database.js`.

---

# Phase 1: Foundation, Security and Production Readiness

**Phase Objective:** Resolve all existing persistence, authentication, file upload, documentation, and testing debt so that SkillBridge operates as a rock-solid, 100% MongoDB-backed, security-hardened foundation before introducing AI, ATS, or real-time infrastructure.

**Problems Addressed:**
- Five backend stores still rely on synchronous local JSON file I/O (`server/data/*.json`), which is ephemeral on Render.
- Authentication lacks refresh token rotation, persistent token revocation, email verification, and a real password reset flow.
- Resume uploads generate synthetic Cloudinary URLs instead of streaming and validating real binary files.
- No OpenAPI specification or centralized structured logging exists.

**Phase Expected Outcome:** 100% MongoDB Atlas persistence with ACID transactions where needed, enterprise-grade auth and file security, full Swagger/OpenAPI documentation, expanded automated test coverage, and zero-downtime deployment verification.

---

## 1.1 Existing Codebase Audit and Technical Debt Resolution

### A. Objective
Eliminate all synchronous JSON-store fallbacks in active business logic, fix verified bugs (`login` sending registration emails, `sessionStorage` token mismatch, stage naming drift), remove dead wrapper files, and standardize async error handling.

### B. Current Implementation
- `server/src/db/studentStore.js`, `jobStore.js`, `recruiterStore.js`, `adminStore.js`, and `analyticsStore.js` use `fs.readFileSync`/`fs.writeFileSync` against `server/data/*.json` even though Mongoose models exist in `server/src/models/`.
- `server/src/services/emailService.js` persists email logs to `server/data/sentEmails.json`.
- `server/src/controllers/auth.controller.js` (`login`) calls `emailService.sendRegistrationConfirmation(...)`.
- `src/context/AuthContext.jsx` saves tokens to `sessionStorage` when `rememberMe` is false, but `src/services/apiClient.js` only reads `localStorage.getItem('skillbridge_token')`.
- `server/src/db/userStore.js` hashes `'password123'` and `'admin123'` synchronously at module load time.
- `src/components/shared/DevRoleSwitcher.jsx` is a 1-line re-export wrapper; `RecruiterSettings` in `src/routes/AppRoutes.jsx` renders `StudentSettings`.

### C. Existing Limitations
- Render's container filesystem is ephemeral; any data written to `server/data/*.json` is wiped on redeploy or restart.
- Synchronous `fs` I/O blocks the Node.js event loop under concurrent load.
- Stage naming mismatch (`'in-review'`/`'offer'` in frontend vs `'Applied'`/`'Hired'` in `Application.js`) causes filtering inconsistencies.

### D. Proposed Implementation
1. Refactor all 5 remaining JSON stores (`studentStore`, `jobStore`, `recruiterStore`, `adminStore`, `analyticsStore`) to `async/await` Mongoose queries against `StudentProfile`, `RecruiterProfile`, `Job`, `Application`, and `AdminSettings`.
2. Replace `sentEmails.json` with a Mongoose `EmailLog` collection.
3. Introduce a centralized `AppError` class and `asyncHandler` wrapper to eliminate repetitive `try/catch` boilerplate across controllers.
4. Fix `apiClient.js` token lookup (`localStorage || sessionStorage`), remove registration email dispatch from `login()`, isolate dev seed hashes strictly to `seedMongo.js` (non-production only), standardize application status enums, and create a dedicated `RecruiterSettings` page.

### E. Frontend Changes
- **`MODIFIED`** `src/services/apiClient.js`: Read token from `localStorage.getItem('skillbridge_token') || sessionStorage.getItem('skillbridge_token')`; clear both on 401.
- **`NEW`** `src/pages/recruiter/RecruiterSettings.jsx`: Dedicated recruiter account/notification/company settings page replacing `StudentSettings` reuse in `src/routes/AppRoutes.jsx`.
- **`MODIFIED`** `src/pages/recruiter/RecruiterCandidates.jsx` & `RecruiterApplications.jsx`: Align stage filter constants with canonical backend enum values.

### F. Backend Changes
- **`MODIFIED`** `server/src/db/studentStore.js`, `jobStore.js`, `recruiterStore.js`, `adminStore.js`, `analyticsStore.js`: Full async Mongoose implementation; remove `fs` JSON writes in production.
- **`MODIFIED`** `server/src/controllers/*.controller.js`: `await` all store calls consistently; remove `sendRegistrationConfirmation` from `auth.controller.js:login`.
- **`MODIFIED`** `server/src/db/userStore.js`: Remove top-level `bcrypt.hashSync('password123')` and `'admin123'`.
- **`NEW`** `server/src/utils/AppError.js` & `server/src/middleware/asyncHandler.js`: Standardized operational errors with HTTP status and machine-readable `code`.

### G. Database Changes
- **`NEW`** `server/src/models/EmailLog.js`: `{ id, to[], from, subject, status, providerId, idempotencyKey, error, metadata, createdAt }` with TTL index on `createdAt` (90 days) and index on `idempotencyKey`.
- **`MODIFIED`** `server/src/models/Application.js`: Align status enum values consistently with frontend and analytics.

### H. APIs
- No breaking route URL changes; all existing `/api/*` endpoints preserve response envelopes while becoming 100% MongoDB-backed.

### I. Technology and Dependencies
- No new external packages required (uses existing `mongoose` 9.12.0 and Express 4.22.1).

### J. Implementation Steps
1. Create `AppError.js`, `asyncHandler.js`, and `EmailLog.js`.
2. Refactor `jobStore.js`, `studentStore.js`, `recruiterStore.js`, `adminStore.js`, and `analyticsStore.js` to async Mongoose one module at a time, updating their controllers to `await` every call.
3. Update `emailService.js` to write to `EmailLog` and remove `sentEmails.json` writes in production.
4. Fix `auth.controller.js` login email bug and remove hardcoded hashes from `userStore.js`.
5. Fix `apiClient.js` token lookup and create `RecruiterSettings.jsx`.

### K. Testing Requirements
- Verify all 16 `server/test_*.js` scripts and `server/tests/backend.test.js` pass against an ephemeral/test MongoDB instance with zero reliance on `server/data/*.json`.
- Add unit test in `src/tests/authForms.test.jsx` verifying `rememberMe = false` stores and attaches token via `sessionStorage`.

### L. Acceptance Criteria
- Zero `fs.writeFileSync` calls execute in `NODE_ENV=production` across the entire `server/src/` tree.
- Server startup does not run synchronous `bcrypt.hashSync`.
- All existing backend and frontend tests pass with 0 regressions.

### M. Dependencies
- None (first prerequisite for all subsequent phases).

### N. Resume Value
Demonstrates legacy-to-cloud database refactoring, elimination of blocking synchronous I/O in Node.js, operational error architecture, and disciplined technical debt remediation.

---

## 1.2 Authentication and Security Hardening

### A. Objective
Upgrade SkillBridge's authentication from a single long-lived JWT with an in-memory blacklist to a production-hardened security system supporting short-lived access tokens, rotating refresh tokens with reuse detection, persistent revocation, email verification, real password reset, CSRF protection, and binary file upload validation.

### B. Current Implementation
- `server/src/config/jwt.js` signs a single 7-day JWT with `jti`.
- `server/src/services/tokenBlacklist.js` stores revoked tokens in an in-memory `Set`.
- `src/pages/public/ForgotPasswordPage.jsx` is a `setTimeout` mock; no backend reset endpoints exist.
- `User.isVerified` exists in `server/src/models/User.js` but is never populated via verification links.
- `server/src/controllers/student.controller.js` (`uploadResume`) accepts JSON body metadata and fabricates a Cloudinary URL without uploading binary bytes or checking magic bytes.

### C. Existing Limitations
- Compromised 7-day access tokens remain valid across server restarts (in-memory blacklist is lost).
- Users cannot recover forgotten passwords or verify email ownership.
- Resume upload is vulnerable to spoofed MIME types and does not store real files in Cloudinary.
- Cookie-based authentication (`req.cookies.token`) lacks explicit CSRF token validation for state-changing requests.

### D. Proposed Implementation
1. **Short-Lived Access + Rotating Refresh Tokens:** Access JWT expires in `15m`; opaque cryptographically random refresh token (stored SHA-256 hashed in `RefreshToken` collection) expires in `7d` (HTTP-only, `SameSite=Lax`, `Secure` in prod, scoped to `/api/auth/refresh`). Reuse of a rotated token revokes the entire token family.
2. **Persistent Token Revocation:** Store revoked access JWT `jti` values in MongoDB `RevokedToken` collection with a TTL index matching token expiry (upgraded to Redis in Phase 5.1).
3. **Password Reset & Email Verification:** Generate 32-byte random tokens (stored SHA-256 hashed with 1-hour expiry for reset, 24-hour for verification), dispatched via `emailService.js`.
4. **Real File Upload Validation & Cloudinary Streaming:** Use `multer` (memory storage, 5 MB limit) + `file-type` magic-byte inspection (verifying real `%PDF-` or ZIP/DOCX headers) before streaming to Cloudinary as `authenticated` raw assets, returning time-limited signed URLs from `GET /api/student/resumes/:id/access`.
5. **CSRF & IDOR Hardening:** Double-submit CSRF token cookie for cookie-authenticated mutations; audit all `:id` routes to enforce strict ownership checks.

### E. Frontend Changes
- **`MODIFIED`** `src/services/apiClient.js`: Add 401 response interceptor queue that automatically calls `POST /api/auth/refresh` once and retries failed requests before logging out.
- **`MODIFIED`** `src/pages/public/ForgotPasswordPage.jsx`: Wire to `POST /api/auth/forgot-password`.
- **`NEW`** `src/pages/public/ResetPasswordPage.jsx` & `src/pages/public/VerifyEmailPage.jsx`: Handle `/reset-password/:token` and `/verify-email/:token` routes in `src/routes/AppRoutes.jsx`.
- **`MODIFIED`** `src/pages/student/StudentProfile.jsx`: Upload actual `FormData` binary files to `POST /api/student/resumes` and display email verification status banner.
- **`NEW`** `src/components/settings/ActiveSessionsSection.jsx`: View active sessions/devices and revoke individual or all sessions.

### F. Backend Changes
- **`MODIFIED`** `server/src/config/jwt.js`: Split into `signAccessToken` (15m) and `generateRefreshToken` (opaque + SHA-256 hash).
- **`MODIFIED`** `server/src/services/tokenBlacklist.js`: Persist revoked `jti` records to `RevokedToken` model.
- **`MODIFIED`** `server/src/controllers/auth.controller.js` & `server/src/routes/auth.routes.js`: Add `refreshToken`, `forgotPassword`, `resetPassword`, `verifyEmail`, `resendVerification`, `getSessions`, `revokeSession`.
- **`NEW`** `server/src/middleware/upload.middleware.js`: `multer` memory uploader + `file-type` magic-byte validator.
- **`NEW`** `server/src/middleware/csrf.middleware.js`: Double-submit CSRF verification for cookie-only mutations.
- **`MODIFIED`** `server/src/services/cloudinaryService.js`: Add `uploadBuffer(buffer, options)` and `generateSignedDownloadUrl(publicId, expiresInSec)` using official Cloudinary SDK.

### G. Database Changes
- **`NEW`** `server/src/models/RefreshToken.js`: `{ userId, tokenHash, familyId, userAgent, ipAddress, isRevoked, replacedByHash, expiresAt }` with TTL index on `expiresAt` and index on `{ userId: 1, familyId: 1 }`.
- **`NEW`** `server/src/models/RevokedToken.js`: `{ jti (unique), expiresAt }` with TTL index on `expiresAt`.
- **`MODIFIED`** `server/src/models/User.js`: Add `emailVerifiedAt`, `emailVerificationTokenHash`, `emailVerificationExpiresAt`, `passwordResetTokenHash`, `passwordResetExpiresAt`, `lastLoginAt`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/auth/refresh` | `NEW` | Rotate refresh token & issue new 15m access JWT | Refresh Cookie |
| `POST` | `/api/auth/forgot-password` | `NEW` | Dispatch password reset link (constant-time response) | Public (Rate-limited) |
| `POST` | `/api/auth/reset-password` | `NEW` | Validate token, update password hash, revoke all sessions | Public (Rate-limited) |
| `POST` | `/api/auth/verify-email` | `NEW` | Verify account email via token | Public |
| `POST` | `/api/auth/resend-verification` | `NEW` | Resend verification link | Authenticated |
| `GET` | `/api/auth/sessions` | `NEW` | List active refresh token sessions | Authenticated |
| `DELETE` | `/api/auth/sessions/:id` | `NEW` | Revoke specific device session | Authenticated |
| `POST` | `/api/student/resumes` | `MODIFIED` | Accept `multipart/form-data` binary upload | Student |

### I. Technology and Dependencies
- `multer` (multipart/form-data stream parsing), `file-type` (binary magic-byte inspection), `cloudinary` (official Node SDK for signed uploads/downloads).

### J. Implementation Steps
1. Create `RefreshToken` and `RevokedToken` models and update `User.js`.
2. Implement refresh token issuance, rotation, and reuse detection in `auth.controller.js`.
3. Implement email verification and password reset endpoints + email templates in `server/src/templates/emailTemplates.js`.
4. Implement `upload.middleware.js` with `multer` + `file-type` and integrate real Cloudinary upload/signed URL generation in `cloudinaryService.js` and `student.controller.js`.
5. Add Axios silent refresh interceptor and new frontend pages (`ResetPasswordPage`, `VerifyEmailPage`, `ActiveSessionsSection`).

### K. Testing Requirements
- Security tests: refresh token reuse triggers full family revocation; expired/tampered reset tokens fail; disguised `.exe` renamed to `.pdf` fails magic-byte check; revoked token rejected even after simulated server restart; IDOR tests verify user A cannot access/delete user B's sessions or resumes.

### L. Acceptance Criteria
- Access tokens expire in 15m and silently refresh without interrupting user workflows.
- Password reset and email verification work end-to-end with hashed single-use tokens.
- Uploaded resumes are verified by magic bytes and stored privately in Cloudinary with signed access URLs.

### M. Dependencies
- Depends on **1.1** (MongoDB persistence for all stores and `EmailLog`).

### N. Resume Value
Demonstrates OAuth2/JWT refresh token rotation with reuse detection, OWASP file-upload defense-in-depth (magic bytes + signed URLs), CSRF mitigation, and session management.

---

## 1.3 Database Optimization

### A. Objective
Optimize MongoDB schema relationships, compound indexes, query projections, multi-document ACID transactions, and soft-delete/archival policies for high-throughput production workloads.

### B. Current Implementation
- `server/src/config/database.js` sets `autoIndex: !isProduction`, `maxPoolSize: 10`, and `minPoolSize: 2`.
- Models use string `id` fields alongside MongoDB `_id` with basic single-field indexes and only 2 compound indexes (`Job`: `{ status, recruiterId }`, `{ company, status }`; `Application`: `{ studentId, jobId }` unique, `{ recruiterId, status }`).
- Multi-step mutations (e.g., applying to a job and incrementing `Job.applicantsCount`, or deleting an account across `User`, `StudentProfile`, `Application`, `Notification`) run without MongoDB transactions.

### C. Existing Limitations
- Because `autoIndex` is `false` in production, new indexes are never built automatically unless a deployment index-sync script exists.
- Non-atomic multi-collection writes can leave counters (`applicantsCount`, `shortlistedCount`) or orphan records inconsistent upon partial failure.
- Missing compound indexes cause collection scans (`COLLSCAN`) on filtered job queries, candidate lookups, and audit log filtering.

### D. Proposed Implementation
1. **Compound Index Audit & Sync Script:** Define targeted compound indexes matching every frequent query pattern and add `server/src/scripts/syncIndexes.js` (`npm run db:indexes`).
2. **MongoDB ACID Transactions:** Wrap critical multi-document operations (`applyToJob` + counter increment + notification; `deleteAccount` cascading cleanup; `updateCandidateStage` + `shortlistedCount` update) in `mongoose.startSession()` / `session.withTransaction()`.
3. **Query Optimization:** Enforce `.lean()` on all read-only queries, explicit `.select()` projections to avoid over-fetching large arrays/embeddings, and cursor/offset pagination caps (`maxLimit = 50`).
4. **Archival & Soft-Delete Policy:** Add `deletedAt` / `isArchived` fields for jobs and closed accounts so recruiter historical analytics remain accurate while PII is purged on account deletion.

### E. Frontend Changes
- None required (transparent performance & consistency upgrade).

### F. Backend Changes
- **`NEW`** `server/src/scripts/syncIndexes.js`: Connects to MongoDB Atlas and runs `Model.syncIndexes()` across all registered models.
- **`NEW`** `server/src/utils/withTransaction.js`: Reusable helper wrapping `mongoose.startSession()` with graceful fallback for standalone local MongoDB instances (non-replica-set dev).
- **`MODIFIED`** `server/src/db/*.js`: Add `.lean()`, `.select()` projections, and transactional writes for job application, stage transitions, and account deletion.

### G. Database Changes
- **`MODIFIED` Indexes:**
  - `Job`: `{ status: 1, type: 1, arrangement: 1, minSalary: -1, createdAt: -1 }`, `{ skills: 1, status: 1 }`, `{ recruiterId: 1, createdAt: -1 }`.
  - `Application`: `{ jobId: 1, status: 1, appliedAt: -1 }`, `{ studentId: 1, appliedAt: -1 }`.
  - `AuditLog`: `{ targetType: 1, targetId: 1, timestamp: -1 }`, `{ action: 1, timestamp: -1 }`.
  - `User`: `{ role: 1, status: 1, createdAt: -1 }`.

### H. APIs
- No new public endpoints; existing list endpoints enforce `limit <= 50` and consistent `{ data, pagination: { page, limit, total, totalPages } }` metadata.

### I. Technology and Dependencies
- Existing `mongoose` 9.12.0 + MongoDB Atlas replica set (transactions supported natively on Atlas M0+).

### J. Implementation Steps
1. Audit every query in `server/src/db/*.js` and map required compound indexes.
2. Add indexes to Mongoose schemas and create `syncIndexes.js`.
3. Create `withTransaction.js` and wrap `applyToJob`, `withdrawApplication`, `updateCandidateStage`, and `deleteAccount`.
4. Add `.lean()` and `.select()` projections to all read queries and run `explain('executionStats')` to verify `IXSCAN`.

### K. Testing Requirements
- Integration tests verifying rollback behavior when an error occurs mid-transaction (e.g., `applicantsCount` is not incremented if application insert fails).
- Index verification test confirming `syncIndexes.js` completes without conflicts.

### L. Acceptance Criteria
- All core read queries execute with `IXSCAN` (zero `COLLSCAN` on `Job`, `Application`, `Notification`, `AuditLog`).
- Application submission and account deletion execute atomically via MongoDB transactions.
- `npm --prefix server run db:indexes` succeeds idempotently.

### M. Dependencies
- Depends on **1.1** (all stores migrated to Mongoose).

### N. Resume Value
Demonstrates MongoDB query plan optimization (`explain()`), ESR compound indexing strategy, multi-document ACID transactions, and production index lifecycle management.

---

## 1.4 API Documentation

### A. Objective
Provide an authoritative, always-up-to-date OpenAPI 3.1 specification and interactive Swagger UI documenting all SkillBridge endpoints, request/response schemas, authentication methods, RBAC permissions, and standardized error codes.

### B. Current Implementation
- No OpenAPI/Swagger specification exists. API contracts are distributed across `server/src/routes/*.js`, `server/src/validators/*.js`, and `src/services/*.js`.

### C. Existing Limitations
- Frontend developers, QA engineers, and external reviewers have no single interactive reference for endpoints, validation constraints, or error formats.

### D. Proposed Implementation
1. Configure `swagger-jsdoc` with OpenAPI 3.1 base definition (`server/src/config/swagger.js`) documenting Bearer JWT and HTTP-only cookie security schemes plus standardized error schemas (`400`, `401`, `403`, `404`, `409`, `429`, `500`).
2. Annotate all route files (`auth`, `student`, `job`, `application`, `recruiter`, `admin`, `notification`) with JSDoc `@openapi` blocks, including required roles (`student`, `recruiter`, `admin`).
3. Mount interactive Swagger UI at `GET /api/docs` and raw JSON spec at `GET /api/docs.json` (configurable via `ENABLE_API_DOCS` in production).

### E. Frontend Changes
- **`MODIFIED`** `README.md` / footer developer link: Link to `/api/docs` for API exploration.

### F. Backend Changes
- **`NEW`** `server/src/config/swagger.js`: OpenAPI 3.1 metadata, reusable component schemas, security schemes, and error models.
- **`MODIFIED`** `server/src/app.js`: Mount `/api/docs` and `/api/docs.json` before `/api/*` 404 handler; adjust Helmet CSP on `/api/docs` route so Swagger UI assets render cleanly.
- **`MODIFIED`** `server/src/routes/*.routes.js`: Add complete `@openapi` JSDoc annotations for every endpoint.

### G. Database Changes
- None.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/docs` | `NEW` | Interactive Swagger UI | Public (or Admin-gated via env) |
| `GET` | `/api/docs.json` | `NEW` | Machine-readable OpenAPI 3.1 JSON spec | Public (or Admin-gated via env) |

### I. Technology and Dependencies
- `swagger-jsdoc` (generates OpenAPI spec from route annotations), `swagger-ui-express` (serves interactive UI).

### J. Implementation Steps
1. Create `server/src/config/swagger.js` with shared schemas (`User`, `Job`, `Application`, `ErrorResponse`, `PaginationMeta`).
2. Document all 7 existing route modules with request bodies, query params, response schemas, and role badges.
3. Mount `/api/docs` and `/api/docs.json` in `server/src/app.js`.
4. Validate generated OpenAPI JSON against OpenAPI 3.1 schema in CI.

### K. Testing Requirements
- Automated test asserting `GET /api/docs.json` returns HTTP 200, valid OpenAPI `3.1.0` JSON, and covers 100% of registered Express `/api/*` routes.

### L. Acceptance Criteria
- `/api/docs` renders cleanly without CSP errors and supports "Try it out" with Bearer authentication.
- Every active `/api/*` route is documented with status codes, request/response schemas, and role requirements.

### M. Dependencies
- Depends on **1.2** (finalized auth endpoints) and **1.3** (standardized pagination schemas).

### N. Resume Value
Demonstrates contract-first API engineering, OpenAPI 3.1 specification authoring, and developer experience (DX) best practices.

---

## 1.5 Advanced Testing

### A. Objective
Consolidate and expand automated testing across backend and frontend with real MongoDB integration testing, strict role-isolation checks, authentication/security regression suites, and code coverage enforcement.

### B. Current Implementation
- Frontend: 5 Vitest suites (`src/tests/*.test.jsx`, 31 tests) with mocked Axios (`src/tests/mocks/mockData.js`).
- Backend: 16 standalone Node scripts (`server/test_*.js`) + 1 Vitest/Supertest suite (`server/tests/backend.test.js`, 35 tests).

### C. Existing Limitations
- Standalone `server/test_*.js` scripts mutate local JSON files (`server/data/*.json`) during test runs and do not use an isolated in-memory MongoDB instance.
- No coverage thresholds (`@vitest/coverage-v8`) are enforced.
- Frontend lacks multi-step integration tests covering full auth refresh, profile edit -> save -> reload, and error recovery flows.

### D. Proposed Implementation
1. Introduce `mongodb-memory-server` for isolated, fast, deterministic backend integration tests that exercise real Mongoose schemas, indexes, and transactions without touching production Atlas.
2. Migrate legacy `server/test_*.js` assertions into structured Vitest suites under `server/tests/` (`auth.test.js`, `student.test.js`, `recruiter.test.js`, `admin.test.js`, `security.test.js`, `transactions.test.js`).
3. Configure `@vitest/coverage-v8` with minimum coverage thresholds (75% statements/lines for backend services & controllers, 70% for frontend).
4. Add frontend integration tests for token refresh, protected route redirects, form error handling, and role isolation.

### E. Frontend Changes
- **`NEW`** `src/tests/authRefresh.test.jsx` & `src/tests/recruiterWorkflow.test.jsx`: Integration tests for silent token refresh, password reset, and recruiter job/candidate workflows.
- **`MODIFIED`** `vite.config.js`: Add Vitest coverage configuration (`v8` provider, thresholds).

### F. Backend Changes
- **`NEW`** `server/tests/setup.js`: Boots `MongoMemoryReplSet` before tests, clears collections between tests, and tears down cleanly.
- **`NEW`** `server/tests/security.test.js` & `server/tests/transactions.test.js`: Dedicated IDOR, refresh-token reuse, file-upload magic-byte, and transaction rollback tests.
- **`MODIFIED`** `server/package.json`: Add `test:coverage` script.

### G. Database Changes
- None (uses ephemeral `MongoMemoryReplSet` for test isolation).

### H. APIs
- None.

### I. Technology and Dependencies
- `mongodb-memory-server` (in-memory MongoDB replica set supporting transactions in CI), `@vitest/coverage-v8` (V8 coverage reporting).

### J. Implementation Steps
1. Set up `server/tests/setup.js` with `MongoMemoryReplSet`.
2. Migrate and expand backend test suites to run purely against in-memory MongoDB.
3. Add frontend integration tests for auth refresh and recruiter flows.
4. Enable coverage thresholds in both root and `server/` Vitest configs.

### K. Testing Requirements
- Full backend suite runs in < 30 seconds in CI with zero filesystem side effects (`git status` stays completely clean after `npm test`).

### L. Acceptance Criteria
- Zero modifications to `server/data/*.json` occur during test execution.
- Backend and frontend test suites pass with >= 75% backend / >= 70% frontend line coverage.
- All security, role-isolation, and transaction rollback tests pass.

### M. Dependencies
- Depends on **1.1**, **1.2**, and **1.3**.

### N. Resume Value
Demonstrates deterministic database integration testing with replica sets, security regression automation, and CI coverage gating.

---

## 1.6 Production Deployment Improvements

### A. Objective
Harden the Single-Service Render deployment pipeline with strict startup environment validation, deep health checks, post-deploy smoke tests, production-safe logging, and automated CI quality gates.

### B. Current Implementation
- `render.yaml` deploys a single Web Service (`skillbridge-frontend`) with `healthCheckPath: /api/health`.
- `server/src/app.js` exposes `GET /api/health` checking `isDatabaseConnected()`.
- `.github/workflows/ci.yml` runs lint, tests, build, and checks `dist/index.html`.
- `server/src/config/env.js` validates `JWT_SECRET` length in production, while other optional/required variables are checked ad-hoc.

### C. Existing Limitations
- `server/src/config/env.js` does not use Zod schema validation for all environment variables at boot.
- No post-deployment smoke test script verifies live `/api/health`, SPA routing, API 404 isolation, and security headers after Render deploys.
- Logging relies on unstructured `console.log`/`console.error`.

### D. Proposed Implementation
1. **Zod Environment Schema:** Validate all required and optional environment variables (`MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `RESEND_API_KEY`, `CLOUDINARY_*`, etc.) on startup with clear, non-secret error messages.
2. **Deep Health & Readiness Probes:** Extend `GET /api/health` (liveness) and add `GET /api/health/ready` (readiness verifying MongoDB ping latency, memory headroom, and `dist/index.html` presence).
3. **Deployment Smoke Test Script:** Add `scripts/smoke-test.mjs` verifying `/`, `/login`, `/api/health`, `/api/unknown` (JSON 404), and Helmet headers against any target URL.
4. **CI/CD Hardening:** Add `npm audit --audit-level=high`, OpenAPI spec validation, and `db:indexes` dry-run to `.github/workflows/ci.yml`.

### E. Frontend Changes
- None.

### F. Backend Changes
- **`MODIFIED`** `server/src/config/env.js`: Replace manual checks with Zod schema validation; fail fast on invalid production config.
- **`MODIFIED`** `server/src/app.js`: Enhance `/api/health` with MongoDB `db.admin().ping()` latency check; add `/api/health/ready`.
- **`NEW`** `scripts/smoke-test.mjs`: Automated HTTP verification script for staging/production URLs.

### G. Database Changes
- None.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/health` | `MODIFIED` | Liveness + MongoDB ping status (200/503) | Public |
| `GET` | `/api/health/ready` | `NEW` | Readiness check (DB ping ms, static bundle check) | Public |

### I. Technology and Dependencies
- Existing `zod` 4.6.7 and Node 22 native `fetch`.

### J. Implementation Steps
1. Rewrite `server/src/config/env.js` using Zod.
2. Upgrade `/api/health` and add `/api/health/ready` in `server/src/app.js`.
3. Create `scripts/smoke-test.mjs` and verify against a local production build.
4. Update `.github/workflows/ci.yml` to run security audit, coverage checks, and OpenAPI validation.

### K. Testing Requirements
- Test startup failure when `NODE_ENV=production` lacks `MONGODB_URI` or valid `JWT_SECRET`.
- Run `node scripts/smoke-test.mjs http://localhost:5000` in CI against the built single-service server.

### L. Acceptance Criteria
- Invalid production configuration fails fast at boot with actionable diagnostics (zero secret leakage).
- Smoke test passes 100% of checks in CI before deployment readiness is marked green.

### M. Dependencies
- Depends on **1.4** and **1.5**.

### N. Resume Value
Demonstrates twelve-factor app configuration validation, liveness/readiness probes, automated deployment smoke testing, and CI/CD quality gates.

---

# Phase 2: Intelligent Resume Processing and Job Recommendations

**Phase Objective:** Evolve SkillBridge's deterministic keyword overlap matcher (`server/src/utils/skillMatcher.js`) into a full intelligent recruitment recommendation engine powered by automated PDF/DOCX resume parsing, a normalized skill taxonomy, vector embeddings, multi-factor semantic ranking, skill gap roadmaps, and quantitative relevance evaluation.

**Problems Addressed:**
- Students must manually type every education, experience, project, and skill entry into `StudentProfile.jsx`.
- `skillMatcher.js` relies on a hardcoded 60-term `SYNONYM_MAP` and cannot understand semantic proximity (e.g., "PyTorch" relating to "Deep Learning" or "Express.js" relating to "Backend APIs").
- Job listings lack personalized multi-factor ranking, explainable match breakdowns, or dynamic learning roadmaps.

**Phase Expected Outcome:** Students upload a PDF/DOCX resume, review and approve AI-extracted profile data in seconds, receive semantically ranked job recommendations with transparent multi-factor explanations and personalized skill-gap roadmaps, and the platform continuously measures recommendation quality with Precision@K and Recall@K.

---

## 2.1 AI-Powered Resume Parsing

### A. Objective
Extract raw text from uploaded PDF and DOCX resumes, parse it into validated structured JSON (skills, education, experience, projects, certifications), and present a human-in-the-loop verification step before merging into `StudentProfile`.

### B. Current Implementation
- `src/pages/student/StudentProfile.jsx` and `server/src/controllers/student.controller.js` (`uploadResume`) store resume metadata only without inspecting document text.
- `StudentProfile.js` already models `education[]`, `experience[]`, `projects[]`, `skills[]`, and `resumes[]`, but lacks `certifications[]` and parsed-draft tracking.

### C. Existing Limitations
- Zero automated extraction from PDF/DOCX files.
- High onboarding friction for students who already have polished resumes.

### D. Proposed Implementation
1. When a student uploads a resume (via Phase 1.2 binary upload), run `pdf-parse` (PDF) or `mammoth` (DOCX) to extract clean text.
2. Pass sanitized resume text to an LLM structured-output parser (Zod-validated JSON schema) via the provider abstraction (can start with a lightweight parser adapter and unify with Phase 4.7).
3. Persist extraction result in `ResumeParseJob` with status (`queued`, `processing`, `parsed`, `verified`, `failed`) and never overwrite `StudentProfile` automatically.
4. Present a side-by-side **Resume Review & Merge Drawer** in `StudentProfile.jsx` where the student edits, accepts, or rejects each extracted section before committing.

### E. Frontend Changes
- **`NEW`** `src/components/profile/ResumeParseReviewModal.jsx`: Side-by-side diff UI showing extracted skills, education, experience, projects, and certifications with checkboxes to merge selectively.
- **`MODIFIED`** `src/pages/student/StudentProfile.jsx`: Add "Parse & Auto-Fill Profile" button on uploaded resumes with live parsing status indicator.
- **`MODIFIED`** `src/services/profileService.js`: Add `triggerResumeParse(resumeId)`, `getParseResult(parseJobId)`, `applyParsedProfile(parseJobId, approvedPayload)`.

### F. Backend Changes
- **`NEW`** `server/src/services/resumeTextExtractor.js`: Extracts UTF-8 text from PDF (`pdf-parse`) and DOCX (`mammoth`) buffers with timeout and character-limit guards (max 50,000 chars).
- **`NEW`** `server/src/services/resumeParserService.js`: Calls LLM with strict JSON schema (validated via Zod) to extract structured sections and confidence scores.
- **`MODIFIED`** `server/src/controllers/student.controller.js` & `server/src/routes/student.routes.js`: Add parse trigger, status polling, and verification-merge endpoints.

### G. Database Changes
- **`NEW`** `server/src/models/ResumeParseJob.js`: `{ id, userId, resumeId, status, rawTextHash, extractedData, confidenceScores, errorMessage, verifiedAt, createdAt }` with index `{ userId: 1, createdAt: -1 }`.
- **`MODIFIED`** `server/src/models/StudentProfile.js`: Add `certifications: [{ name, issuer, issueDate, credentialUrl }]`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/student/resumes/:id/parse` | `NEW` | Trigger text extraction & AI parsing | Student (owner) |
| `GET` | `/api/student/resumes/parse-jobs/:jobId` | `NEW` | Retrieve parse status & extracted JSON | Student (owner) |
| `POST` | `/api/student/resumes/parse-jobs/:jobId/apply` | `NEW` | Merge human-verified sections into `StudentProfile` | Student (owner) |

### I. Technology and Dependencies
- `pdf-parse` (PDF text extraction), `mammoth` (DOCX text extraction), `zod` (strict output schema validation), LLM SDK (OpenAI/Gemini JSON mode).

### J. Implementation Steps
1. Create `ResumeParseJob` model and add `certifications` to `StudentProfile.js`.
2. Build `resumeTextExtractor.js` handling PDF/DOCX buffers, malformed files, and scanned-PDF detection (warn if extracted text < 50 chars).
3. Build `resumeParserService.js` with strict Zod output schema and PII-safe logging.
4. Implement the 3 student parse endpoints and `ResumeParseReviewModal.jsx`.
5. Wire profile strength recalculation after verified merge.

### K. Testing Requirements
- Unit tests with fixture PDF/DOCX files (normal, multi-column, empty/scanned, corrupted).
- Integration test confirming unverified parse results NEVER alter `StudentProfile` until `/apply` is called.
- Security test preventing cross-user access to `parse-jobs/:jobId`.

### L. Acceptance Criteria
- Valid PDF and DOCX resumes extract into structured JSON with >= 90% field accuracy on benchmark fixtures.
- Human verification is strictly enforced prior to profile mutation.
- Scanned image-only PDFs return a clear, actionable user message instead of crashing.

### M. Dependencies
- Depends on **1.2** (real binary resume uploads) and **1.3** (MongoDB persistence). Integrates with **4.7** (LLM architecture) and **5.2** (BullMQ async parsing).

### N. Resume Value
Demonstrates document processing pipelines (PDF/DOCX), schema-constrained LLM structured extraction, and human-in-the-loop (HITL) AI UX design.

---

## 2.2 Candidate Profile Intelligence

### A. Objective
Transform raw student profile fields into a normalized, deduplicated, categorized candidate intelligence record that distinguishes verified vs. unverified attributes and powers accurate downstream matching.

### B. Current Implementation
- `StudentProfile.js` stores `skills` as a flat `String[]` array without categories, proficiency levels, deduplication, or provenance.
- `calculateProfileStrength()` in `server/src/db/studentStore.js` computes a static 0–100 score based on field presence.

### C. Existing Limitations
- `"React"`, `"React.js"`, and `"ReactJS"` can coexist as duplicates in a student's skills array.
- No distinction between self-reported skills, resume-extracted skills, and project-evidenced skills.
- No technical skill categorization (Frontend, Backend, Cloud, Data/AI, Design, Soft Skills).

### D. Proposed Implementation
1. Introduce `normalizedSkills[]` on `StudentProfile`: `{ skillId, rawName, canonicalName, category, proficiency, source: 'manual'|'parsed'|'project', verified: Boolean }`.
2. Build `profileIntelligenceService.js` to normalize incoming skills against the Skill Taxonomy (2.3), merge duplicates, categorize skills, compute inferred experience duration (months), and recalculate an enriched `profileStrength` with actionable completeness hints.
3. Surface verified vs. unverified badges and categorized skill pills in `StudentProfile.jsx`.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/student/StudentProfile.jsx`: Group skills by category, display verified/unverified tags, allow one-click verification or removal of parsed skills, and show autocomplete suggestions from the taxonomy.
- **`NEW`** `src/components/profile/ProfileCompletenessCard.jsx`: Dynamic checklist showing exact score gains per missing section.

### F. Backend Changes
- **`NEW`** `server/src/services/profileIntelligenceService.js`: Deduplication, taxonomy mapping, skill categorization, experience-years aggregation, and completeness scoring.
- **`MODIFIED`** `server/src/controllers/student.controller.js`: Invoke `profileIntelligenceService.enrichProfile()` on profile updates and verified resume merges.

### G. Database Changes
- **`MODIFIED`** `server/src/models/StudentProfile.js`: Add `normalizedSkills[]`, `totalExperienceMonths: Number`, `primaryDomain: String`, `profileVersion: Number`. Index `{ 'normalizedSkills.canonicalName': 1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `PUT` | `/api/student/profile` | `MODIFIED` | Automatically normalizes, deduplicates, and categorizes skills on save | Student |
| `PATCH` | `/api/student/profile/skills/verify` | `NEW` | Confirm or reject unverified extracted skills | Student |

### I. Technology and Dependencies
- Existing Mongoose + Skill Taxonomy collection (Subphase 2.3).

### J. Implementation Steps
1. Add `normalizedSkills` and derived fields to `StudentProfile.js`.
2. Implement `profileIntelligenceService.js` with duplicate detection and category grouping.
3. Integrate normalization into `PUT /api/student/profile` and `POST /api/student/resumes/parse-jobs/:jobId/apply`.
4. Update `StudentProfile.jsx` UI to group skills by category and display provenance badges.

### K. Testing Requirements
- Unit tests verifying `['React.js', 'react', 'ReactJS']` collapse into a single canonical `'React'` entry without losing provenance.
- Integration test verifying experience-months calculation handles overlapping date ranges accurately.

### L. Acceptance Criteria
- Duplicate skill variants are automatically merged on save and resume import.
- Every student profile maintains clear separation between verified and unverified skills.

### M. Dependencies
- Depends on **2.1** (AI Resume Parsing) and **2.3** (Skill Taxonomy).

### N. Resume Value
Demonstrates data normalization pipelines, entity deduplication, provenance tracking, and domain-driven profile modeling.

---

## 2.3 Skill Taxonomy and Normalization

### A. Objective
Replace the hardcoded `SYNONYM_MAP` in `server/src/utils/skillMatcher.js` with an extensible, hierarchical MongoDB-backed Skill Taxonomy supporting synonyms, categories, parent-child hierarchies, and related technologies.

### B. Current Implementation
- `server/src/utils/skillMatcher.js` defines a static JS object `SYNONYM_MAP` (~60 entries) and `SKILL_RECOMMENDATIONS` (~10 entries).

### C. Existing Limitations
- Adding new technologies requires code changes and redeployment.
- No parent-child hierarchy (e.g., `Next.js` -> parent `React` -> domain `Frontend Engineering`) or related-skill graph (`Docker` <-> `Kubernetes`, `PostgreSQL` <-> `SQL`).

### D. Proposed Implementation
1. Create a `Skill` MongoDB collection seeded with 500+ curated technical, design, product, and soft skills across domains (`canonicalName`, `slug`, `category`, `aliases[]`, `parentSkillSlug`, `relatedSlugs[]`, `learningResources[]`).
2. Build `skillTaxonomyService.js` with in-memory/Redis-cached alias lookup map (`O(1)` resolution), fuzzy fallback for minor typos, and related-skill proximity scoring (`1.0` exact/alias, `0.6` parent/child, `0.4` related sibling).
3. Provide Admin CRUD endpoints to extend the taxonomy without code deployments and a public autocomplete endpoint for Student Profile & Recruiter Job Creation forms.

### E. Frontend Changes
- **`NEW`** `src/components/ui/SkillAutocompleteInput.jsx`: Reusable multi-select skill input powered by `GET /api/skills/search?q=`, used in `StudentProfile.jsx` and `RecruiterJobCreate.jsx`.
- **`NEW`** `src/pages/admin/AdminSkills.jsx` (or tab in `AdminSettings.jsx`): Admin UI to add/merge skills and synonyms.

### F. Backend Changes
- **`NEW`** `server/src/services/skillTaxonomyService.js`: Canonical normalization, alias map caching, hierarchy traversal, and fuzzy matching.
- **`NEW`** `server/src/routes/skill.routes.js` & `server/src/controllers/skill.controller.js`: Search/autocomplete and admin taxonomy management.
- **`NEW`** `server/src/db/seedSkills.js`: Idempotent seed script for initial 500+ skill taxonomy.
- **`MODIFIED`** `server/src/utils/skillMatcher.js`: Delegate normalization to `skillTaxonomyService.js`.

### G. Database Changes
- **`NEW`** `server/src/models/Skill.js`: `{ canonicalName (unique), slug (unique), category, aliases: [String], parentSkillSlug, relatedSlugs: [String], demandScore, learningTips, estHours }` with indexes on `slug`, `aliases`, `category`, and text index on `{ canonicalName: 'text', aliases: 'text' }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/skills/search?q=` | `NEW` | Autocomplete canonical skills & aliases | Authenticated |
| `POST` | `/api/admin/skills` | `NEW` | Add new skill / alias to taxonomy | Admin |
| `PUT` | `/api/admin/skills/:id` | `NEW` | Update aliases, hierarchy, or learning tips | Admin |

### I. Technology and Dependencies
- Existing Mongoose (optional `fuse.js` for lightweight typo-tolerant fuzzy alias lookup).

### J. Implementation Steps
1. Create `Skill.js` model and `seedSkills.js` with 500+ structured skills.
2. Implement `skillTaxonomyService.js` with fast alias lookup and hierarchy proximity scoring.
3. Expose `/api/skills/search` and admin taxonomy endpoints.
4. Integrate `SkillAutocompleteInput.jsx` into `StudentProfile.jsx` and `RecruiterJobCreate.jsx`.

### K. Testing Requirements
- Unit tests verifying synonym resolution, parent-child proximity (`Next.js` partially satisfies `React`), and unknown-skill passthrough.
- Integration tests for Admin taxonomy CRUD and autocomplete performance (< 30ms).

### L. Acceptance Criteria
- Hardcoded `SYNONYM_MAP` is fully replaced by the `Skill` collection.
- Both students and recruiters use taxonomy-backed autocomplete when adding skills.

### M. Dependencies
- Depends on **1.3** (Database Optimization).

### N. Resume Value
Demonstrates ontology/taxonomy modeling, graph-based skill proximity scoring, and extensible master-data management.

---

## 2.4 Semantic Job Matching

### A. Objective
Upgrade `GET /api/jobs/:id/skill-match` from keyword overlap to a hybrid semantic matching engine combining dense vector embeddings (cosine similarity), taxonomy-aware skill matching, and structured compatibility (experience, education, location, work mode).

### B. Current Implementation
- `server/src/utils/skillMatcher.js` (`calculateSkillMatch`) computes `Match % = (Matching Skills / Total Required Skills) * 100`.
- `server/src/controllers/job.controller.js` (`getJobSkillMatch`) invokes `calculateSkillMatch(studentSkills, job.skills)`.
- `src/components/jobs/SkillMatchWidget.jsx` displays the score and formula.

### C. Existing Limitations
- Ignores job description semantics, student project descriptions, experience level, education background, and work-arrangement/location compatibility.
- Produces 0% overlap when semantically equivalent phrasing is used (e.g., "RESTful microservices in Node" vs "Backend API engineering").

### D. Proposed Implementation
1. **Embedding Generation:** Generate vector embeddings (e.g., 1536-dim via `text-embedding-3-small` or 768-dim via Gemini `text-embedding-004`) for:
   - Canonical student profile text (headline + about + skills + projects + experience) stored on `StudentProfile.profileEmbedding`.
   - Canonical job text (title + description + requirements + skills) stored on `Job.jobEmbedding`.
2. **Hybrid Scoring Formula:**
   - `Semantic Similarity` (40%): Cosine similarity between `profileEmbedding` and `jobEmbedding`.
   - `Taxonomy Skill Overlap` (35%): Exact + hierarchical/related skill match via `skillTaxonomyService`.
   - `Experience & Education Fit` (15%): Compares `totalExperienceMonths` and degree against job expectations.
   - `Location & Work-Mode Fit` (10%): Matches Remote/Hybrid/On-site and city preferences.
3. **Graceful Degradation:** If embeddings are unavailable (e.g., API outage or unembedded record), automatically fall back to taxonomy skill matching + structured fit with a transparent indicator.

### E. Frontend Changes
- **`MODIFIED`** `src/components/jobs/SkillMatchWidget.jsx`: Upgrade badge from "Rule-Based Matcher" to "Semantic Hybrid Match" with visual sub-score bars (Semantic Fit, Skills, Experience/Education, Location/Mode) and transparent breakdown toggle.

### F. Backend Changes
- **`NEW`** `server/src/services/embeddingService.js`: Generates, normalizes, and caches embeddings with cosine similarity utility (`cosineSimilarity(vecA, vecB)`).
- **`NEW`** `server/src/services/semanticMatcherService.js`: Implements the 4-factor hybrid scoring algorithm and generates human-readable match reasons.
- **`MODIFIED`** `server/src/controllers/job.controller.js`: Update `getJobSkillMatch` to call `semanticMatcherService.computeMatch(studentProfile, job)`.
- **`MODIFIED`** `server/src/controllers/recruiter.controller.js` & `student.controller.js`: Trigger embedding refresh when a job or student profile is created/updated.

### G. Database Changes
- **`MODIFIED`** `server/src/models/StudentProfile.js`: Add `profileEmbedding: { type: [Number], select: false }`, `embeddingModel: String`, `embeddingUpdatedAt: Date`.
- **`MODIFIED`** `server/src/models/Job.js`: Add `jobEmbedding: { type: [Number], select: false }`, `embeddingModel: String`, `embeddingUpdatedAt: Date`.
- **Atlas Vector Search Index:** Create MongoDB Atlas Vector Search index (`job_embedding_idx`) on `jobs.jobEmbedding` using `cosine` similarity.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/jobs/:id/skill-match` | `MODIFIED` | Returns hybrid semantic + skill + structured match breakdown | Optional / Student |

### I. Technology and Dependencies
- Embedding API (`text-embedding-3-small` or `text-embedding-004` via LLM provider layer), MongoDB Atlas Vector Search (`$vectorSearch` aggregation stage).

### J. Implementation Steps
1. Add hidden (`select: false`) embedding fields to `StudentProfile` and `Job` models and create Atlas Vector Search index.
2. Implement `embeddingService.js` with cosine similarity and batch backfill script (`server/src/scripts/backfillEmbeddings.js`).
3. Implement `semanticMatcherService.js` combining vector cosine similarity, taxonomy skill score, experience/education fit, and location/work-mode fit.
4. Update `GET /api/jobs/:id/skill-match` and `SkillMatchWidget.jsx` to render the multi-factor breakdown.

### K. Testing Requirements
- Unit tests for `cosineSimilarity` edge cases (zero vectors, identical vectors = 1.0, orthogonal = 0.0).
- Integration test verifying graceful fallback when embedding provider is unavailable.
- Benchmark test verifying semantically related profiles outscore unrelated keyword-stuffed profiles.

### L. Acceptance Criteria
- `GET /api/jobs/:id/skill-match` returns sub-scores for semantic similarity, skill overlap, experience/education, and location/mode.
- Embeddings are excluded from default queries (`select: false`) so API payload sizes do not bloat.

### M. Dependencies
- Depends on **2.2** (Candidate Profile Intelligence) and **2.3** (Skill Taxonomy). Uses **4.7** (LLM Provider) and **5.2** (BullMQ for async embedding generation).

### N. Resume Value
Demonstrates vector embeddings, cosine similarity, MongoDB Atlas Vector Search, hybrid retrieval/ranking design, and resilient AI fallback engineering.

---

## 2.5 Personalized Job Recommendation Engine

### A. Objective
Deliver a personalized, ranked job feed on the Student Dashboard and Jobs page using two-stage retrieval (Atlas Vector Search candidate retrieval + multi-factor re-ranking), match explanations, missing-skill previews, recommendation history, and user feedback loops.

### B. Current Implementation
- `src/pages/student/StudentDashboard.jsx` and `src/pages/student/StudentJobs.jsx` display jobs from `GET /api/jobs` using static `matchScore` fields from seed data or basic filter sorting.
- No recommendation history or user feedback tracking exists.

### C. Existing Limitations
- Every student sees virtually the same job ordering regardless of skills, past applications, saved jobs, or dismissed roles.
- No feedback mechanism exists to learn from "Not Interested" or "Helpful" signals.

### D. Proposed Implementation
1. **Two-Stage Recommendation Pipeline:**
   - *Stage 1 (Candidate Generation):* Use MongoDB Atlas `$vectorSearch` on `Job.jobEmbedding` (filtering `status: 'Active'`, excluding already applied/dismissed jobs) to retrieve top-50 semantic candidates in < 50ms.
   - *Stage 2 (Multi-Factor Re-Ranking):* Score top-50 candidates using `semanticMatcherService` + freshness decay (`createdAt`) + behavioral boost (similarity to saved/applied jobs) - dismissal penalty.
2. **Explainability:** Return top 2–3 human-readable reasons (e.g., *"Strong match with your React & Node.js projects"*, *"Remote arrangement matches your preference"*) and top missing skills per card.
3. **Feedback Loop:** Allow students to click "Not Interested" (with optional reason) or "Save", persisted in `RecommendationFeedback` to refine future rankings.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/student/StudentDashboard.jsx`: Replace static recommended jobs list with live `GET /api/student/recommendations` cards showing match score, reasons, missing skills, and "Not Interested" action.
- **`MODIFIED`** `src/pages/student/StudentJobs.jsx`: Add "Recommended for You" sort option and recommendation reason chips.
- **`MODIFIED`** `src/services/studentService.js`: Add `getRecommendations(params)` and `submitRecommendationFeedback(jobId, action, reason)`.

### F. Backend Changes
- **`NEW`** `server/src/services/recommendationService.js`: Implements two-stage retrieval + re-ranking + cold-start fallback (for new students with empty profiles, recommends popular/trending roles with a prompt to complete profile).
- **`MODIFIED`** `server/src/controllers/student.controller.js` & `server/src/routes/student.routes.js`: Expose recommendation feed and feedback endpoints.

### G. Database Changes
- **`NEW`** `server/src/models/RecommendationFeedback.js`: `{ userId, jobId, impressionId, rankPosition, matchScore, action: 'impression'|'click'|'save'|'apply'|'dismiss', dismissReason, createdAt }` with compound index `{ userId: 1, jobId: 1, action: 1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/student/recommendations` | `NEW` | Ranked personalized job recommendations with explanations | Student |
| `POST` | `/api/student/recommendations/:jobId/feedback` | `NEW` | Record click, save, apply, or dismiss feedback | Student |

### I. Technology and Dependencies
- MongoDB Atlas Vector Search, `semanticMatcherService` (2.4), Redis caching (5.1, optional at this stage).

### J. Implementation Steps
1. Create `RecommendationFeedback.js` model.
2. Build `recommendationService.js` with `$vectorSearch` retrieval, multi-factor re-ranking, and cold-start handling.
3. Add `/api/student/recommendations` and feedback endpoints.
4. Update `StudentDashboard.jsx` and `StudentJobs.jsx` with match reason pills and dismiss controls.

### K. Testing Requirements
- Integration tests verifying dismissed and already-applied jobs are excluded from recommendations.
- Cold-start test verifying a newly registered student with 0 skills receives valid fallback recommendations without errors.

### L. Acceptance Criteria
- Top-10 personalized recommendations return in < 300ms (p95) with explainable match reasons and missing skill highlights.
- Dismissed jobs immediately disappear and are excluded from subsequent queries.

### M. Dependencies
- Depends on **2.4** (Semantic Job Matching).

### N. Resume Value
Demonstrates production two-stage recommender architecture (vector candidate retrieval + multi-factor re-ranking), cold-start handling, and implicit/explicit feedback loops.

---

## 2.6 Skill Gap Analysis

### A. Objective
Compare a student's verified skills against a specific target job or career track, identify prioritized missing skills, estimate learning effort, and generate an actionable, step-by-step learning roadmap.

### B. Current Implementation
- `server/src/utils/skillMatcher.js` returns up to 4 `suggestedImprovements` using a hardcoded 10-skill `SKILL_RECOMMENDATIONS` map with generic fallback tips.

### C. Existing Limitations
- Covers only 10 hardcoded skills; ignores skill prerequisites (e.g., recommending `Kubernetes` before `Docker`) and cannot aggregate skill gaps across multiple target roles (e.g., "All Frontend Developer roles").

### D. Proposed Implementation
1. **Job-Level & Role-Level Gap Engine:** Compare student `normalizedSkills` against either a single `Job` or the top-N active jobs in a target role/domain to calculate market frequency of each missing skill.
2. **Prerequisite-Ordered Roadmap:** Traverse `Skill.parentSkillSlug` and `relatedSlugs` from the Skill Taxonomy (2.3) so foundational skills appear in Week 1 and advanced skills in later milestones, with estimated study hours and curated milestones.
3. **Interactive Roadmap UI:** Allow students to track learning progress and mark a skill as "Learned" to add it directly to their profile and watch their match score update live.

### E. Frontend Changes
- **`NEW`** `src/pages/student/StudentSkillGap.jsx` (route `/student/skill-gap`): Dedicated Skill Gap & Learning Roadmap view allowing comparison against any saved job or target role category.
- **`MODIFIED`** `src/components/jobs/SkillMatchWidget.jsx`: Add "Generate Learning Roadmap" CTA linking to `/student/skill-gap?jobId=:id`.

### F. Backend Changes
- **`NEW`** `server/src/services/skillGapService.js`: Computes missing mandatory vs. preferred skills, prerequisite topological ordering, time estimates, and market demand weighting.
- **`MODIFIED`** `server/src/routes/student.routes.js` & `server/src/controllers/student.controller.js`: Add skill-gap analysis endpoints.

### G. Database Changes
- **`NEW`** `server/src/models/LearningRoadmap.js`: `{ userId, targetJobId, targetRole, missingSkills: [{ skillSlug, priority, estHours, status: 'pending'|'in_progress'|'completed', milestones[] }], createdAt, updatedAt }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/student/skill-gap?jobId=&role=` | `NEW` | Generate prioritized skill gap & learning roadmap | Student |
| `PATCH` | `/api/student/skill-gap/:roadmapId/skills/:slug` | `NEW` | Update learning milestone status / sync to profile | Student |

### I. Technology and Dependencies
- Existing Mongoose + Skill Taxonomy (2.3) + optional LLM enrichment for custom project ideas (Phase 4.7).

### J. Implementation Steps
1. Create `LearningRoadmap.js` model.
2. Implement `skillGapService.js` with topological prerequisite sorting and market demand weighting.
3. Add `/api/student/skill-gap` endpoints.
4. Build `StudentSkillGap.jsx` with milestone tracking and one-click "Add to Profile" sync.

### K. Testing Requirements
- Unit tests verifying prerequisite ordering (e.g., `JavaScript` precedes `React` precedes `Next.js`) and accurate total hour summation.

### L. Acceptance Criteria
- Students can generate a prioritized, prerequisite-ordered learning roadmap for any active job or target role and track progress persistently.

### M. Dependencies
- Depends on **2.3** (Skill Taxonomy) and **2.4** (Semantic Job Matching).

### N. Resume Value
Demonstrates graph topological sorting for prerequisite ordering, market-demand aggregation, and personalized EdTech workflow design.

---

## 2.7 Recommendation Evaluation — ✅ COMPLETED

> **Implementation Summary (Verified):**
> - **Offline Benchmark Dataset (`server/tests/eval/recommendation_benchmark.json`):** 32 synthetic candidate profiles across 10 career domains × 30 diverse jobs (`960` graded relevance pairs on a `0–3` scale, binary threshold `>= 2`), with deterministic unit-normalized concept embeddings (`benchmark-concept-v1`) for reproducible zero-network CI evaluation.
> - **Offline Evaluation Engine (`server/src/scripts/evaluateRecommendations.js`, `npm --prefix server run eval:recommendations`):** Directly benchmarks production `calculateSkillMatch` (`server/src/utils/skillMatcher.js`) vs. production `computeMatch` (`server/src/services/semanticMatcherService.js`):
>   - **Precision@5:** `44.38%` (Baseline) → `50.00%` (Hybrid) (`+5.62 pp` / `+12.7%`)
>   - **Precision@10:** `25.94%` (Baseline) → `27.50%` (Hybrid) (`+1.56 pp` / `+6.0%`)
>   - **Recall@10:** `94.01%` (Baseline) → `99.22%` (Hybrid) (`+5.21 pp` / `+5.5%`)
>   - **NDCG@10:** `87.29%` (Baseline) → `95.61%` (Hybrid) (`+8.32 pp` / `+9.5%`)
>   - **Quality Gate:** PASS (Hybrid outperforms Baseline on both NDCG@10 and Recall@10; exits non-zero on regression).
> - **Online Telemetry API (`GET /api/admin/analytics/recommendations`):** Admin-only endpoint in `server/src/controllers/analytics.controller.js` + `server/src/routes/admin.routes.js` + OpenAPI 3.1 (`89/89` routes covered). Uses MongoDB `$facet` aggregation over `RecommendationFeedback` (reusing `{ createdAt: -1, action: 1 }`) with validated `range=7d|30d|90d|all` and zero-impression-safe rate calculations.
> - **Admin Dashboard (`src/pages/admin/AdminReports.jsx` + `src/services/analyticsService.js`):** Added the **"Recommendation Quality"** section with date-range filters, 5 KPI cards (Impressions, CTR, Save Rate, Application Conversion, Dismiss Rate), Recharts daily trend & rank-position engagement charts, and honest loading/empty/error states.
> - **Verification:** 19/19 backend test files (145/145 tests, 81.99% lines / 79.82% statements), 15/15 frontend test files (70/70 tests, 72.47% lines), 0 ESLint errors, clean Vite build, 15/15 models index-verified, 89/89 OpenAPI 3.1 routes validated.

### A. Objective
Establish an offline and online evaluation framework measuring recommendation relevance using standard information retrieval metrics (Precision@K, Recall@K, NDCG@K, CTR, and Application Conversion Rate).

### B. Current Implementation
- No evaluation suite or recommendation quality monitoring exists.

### C. Existing Limitations
- Weight changes in `semanticMatcherService` or embedding model upgrades cannot be objectively verified for quality improvements or regressions.

### D. Proposed Implementation
1. **Offline Benchmark Suite:** Create a labeled golden evaluation dataset (`server/tests/eval/recommendation_benchmark.json`) of 30+ synthetic candidate profiles paired with graded relevance labels (`0–3`) across jobs, and a CLI evaluation script computing **Precision@5**, **Precision@10**, **Recall@10**, and **NDCG@10** comparing baseline keyword matcher vs. hybrid semantic engine.
2. **Online Telemetry Dashboard:** Aggregate `RecommendationFeedback` (impressions, clicks, saves, applies, dismissals) in MongoDB to track online CTR, save rate, and dismiss rate by rank position in `AdminReports.jsx`.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/admin/AdminReports.jsx`: Add "Recommendation Quality" analytics card displaying online CTR, apply conversion, and dismiss rate over time.

### F. Backend Changes
- **`NEW`** `server/src/scripts/evaluateRecommendations.js`: Runs offline Precision@K, Recall@K, and NDCG@K benchmarks comparing `skillMatcher` (baseline) vs. `semanticMatcherService` (upgraded) and prints a markdown comparison report.
- **`MODIFIED`** `server/src/controllers/analytics.controller.js`: Add `GET /api/admin/analytics/recommendations` endpoint.

### G. Database Changes
- Uses `RecommendationFeedback` collection (from 2.5) with compound index `{ createdAt: -1, action: 1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/admin/analytics/recommendations` | `NEW` | Online recommendation CTR, conversion & dismiss metrics | Admin |

### I. Technology and Dependencies
- Pure Node.js IR metric calculations + MongoDB aggregation pipelines.

### J. Implementation Steps
1. Author golden benchmark dataset (`recommendation_benchmark.json`).
2. Implement `evaluateRecommendations.js` computing Precision@K, Recall@K, and NDCG@K.
3. Add online recommendation metrics aggregation endpoint for Admin dashboard.
4. Record before/after metrics (baseline vs. semantic hybrid) for Phase 6.7 resume documentation.

### K. Testing Requirements
- Automated assertion in evaluation script that hybrid semantic matching outperforms deterministic baseline on NDCG@10 and Recall@10.

### L. Acceptance Criteria
- `npm --prefix server run eval:recommendations` outputs reproducible Precision@5, Recall@10, and NDCG@10 scores showing measurable improvement over baseline.
- Admin dashboard displays live online recommendation engagement metrics.

### M. Dependencies
- Depends on **2.5** (Personalized Job Recommendation Engine).

### N. Resume Value
Demonstrates ML/IR evaluation rigor (Precision@K, Recall@K, NDCG@K), offline/online metric tracking, and data-driven model iteration—a standout differentiator in engineering interviews.

---

# Phase 3: Advanced Applicant Tracking System (ATS)

**Phase Objective:** Evolve SkillBridge's current flat-list recruiter candidate view (`src/pages/recruiter/RecruiterCandidates.jsx`) and fixed 5-stage application flow into an enterprise-grade Applicant Tracking System featuring 8 standardized stages, recruiter-configurable pipelines, an interactive drag-and-drop Kanban board, assessment management, multi-round interviews with rubrics, automated recruitment workflows, and a tamper-evident candidate audit trail.

**Problems Addressed:**
- `Application.js` supports only 6 flat statuses (`Applied`, `Shortlisted`, `Interview`, `Rejected`, `Withdrawn`, `Hired`) and a single `interview` subdocument—preventing multi-round interviews, screening stages, assessments, and offers.
- Recruiters cannot customize pipelines per job, drag candidates across stages, perform bulk stage updates, or assign/grade take-home or technical assessments.

**Phase Expected Outcome:** Recruiters manage end-to-end hiring through customizable Kanban pipelines, structured assessments, multi-round interview rubrics, event-driven candidate communications, and complete auditability.

---

## 3.1 Advanced Recruitment Pipeline — ✅ COMPLETED

> **Implementation Summary (Verified):**
> - **Canonical Stages (`server/src/constants/applicationStatus.js` & `src/constants/applicationStatus.js`):** Standardized all 9 canonical stage keys (`applied`, `screening`, `shortlisted`, `assessment`, `interview`, `offer`, `hired`, `rejected`, `withdrawn`) across DB, API, state machine, filters, badges, and UI.
> - **State Machine (`server/src/services/pipelineStateMachine.js`, `90.77%` line coverage):** Single source of truth for transition validation (`ALLOWED_TRANSITIONS`), terminal-stage immutability (`hired`, `rejected`, `withdrawn`), explicit `overrideTerminal=true` + reason enforcement (while strictly protecting candidate-initiated `withdrawn`), required rejection reasons (`>= 3` chars), optional `offerDetails` validation, atomic single-stage `transitionStage()`, and atomic all-or-nothing `bulkTransitionStages()` (`MAX_BULK_BATCH_SIZE = 50`).
> - **Models (`Application.js`, `Job.js`):** Added `currentStageId`, `rejectionReason`, `hiredAt`, `offerDetails`, append-only `stageHistory[]`, and `Job.stageCounts` atomically synchronized with `applicantsCount` and `shortlistedCount`.
> - **APIs & OpenAPI 3.1 (`90/90` = 100% coverage):** Updated `PATCH /api/recruiter/candidates/:id/stage` and added `POST /api/recruiter/candidates/bulk-stage` with strict Zod validation (`recruiter.validator.js`).
> - **Migration (`server/src/db/migrations/001_normalize_application_stages.js`):** Idempotent dry-run & execute migration (`npm --prefix server run db:migrate:stages -- --dry-run` / `npm --prefix server run db:migrate:stages`) that normalizes legacy statuses, initializes missing `stageHistory`, preserves existing history, and reports unknown statuses without corrupting them.
> - **UI (`StudentApplications.jsx`, `RecruiterCandidates.jsx`, `RecruiterApplications.jsx`, `recruiterService.js`):** 7-step truthful student progression stepper + Rejected/Withdrawn terminal banners; state-machine-aware recruiter stage dropdown, required Rejection Reason modal, and terminal-stage locks.
> - **Verification:** 20/20 backend suites (154/154 tests, 82.51% lines / 80.40% statements), 16/16 frontend suites (74/74 tests, 73.20% lines), 0 ESLint errors, clean Vite build (4.99s), 90/90 OpenAPI 3.1 routes validated.

### A. Objective
Expand the core application lifecycle into a validated 8-stage recruitment state machine (`Applied`, `Resume Screening`, `Shortlisted`, `Assessment`, `Interview`, `Offer`, `Hired`, `Rejected`, plus candidate-initiated `Withdrawn`) with strict transition rules.

### B. Current Implementation
- `server/src/models/Application.js` uses `status: enum ['Applied', 'Shortlisted', 'Interview', 'Rejected', 'Withdrawn', 'Hired']`.
- `server/src/controllers/recruiter.controller.js` (`updateCandidateStage`) allows arbitrary stage overwrites without state-machine validation.

### C. Existing Limitations
- Missing `Resume Screening`, `Assessment`, and `Offer` stages.
- Invalid transitions (e.g., moving a `Withdrawn` or `Hired` candidate back to `Applied` without override reason) are not prevented.

### D. Proposed Implementation
1. Define canonical stage keys: `applied`, `screening`, `shortlisted`, `assessment`, `interview`, `offer`, `hired`, `rejected`, `withdrawn`.
2. Build a `pipelineStateMachine.js` validator enforcing valid forward/backward transitions, requiring a reason for `rejected` or terminal-stage overrides, and atomically updating `Job` stage counters and `Application.stageHistory`.
3. Provide an idempotent migration script mapping existing legacy statuses (`in-review` -> `screening`, `Applied` -> `applied`, etc.).

### E. Frontend Changes
- **`MODIFIED`** `src/pages/student/StudentApplications.jsx`: Render rich 8-step visual progress stepper reflecting the candidate's real-time stage.
- **`MODIFIED`** `src/pages/recruiter/RecruiterCandidates.jsx` & `RecruiterApplications.jsx`: Update stage badges, filter tabs, and transition dropdowns to use the 8 canonical stages with rejection reason modal.

### F. Backend Changes
- **`NEW`** `server/src/services/pipelineStateMachine.js`: Enforces allowed transitions, terminal-stage guards, and required metadata (e.g., rejection reason, offer summary).
- **`MODIFIED`** `server/src/controllers/recruiter.controller.js`: Route `PATCH /api/recruiter/candidates/:id/stage` through `pipelineStateMachine.transitionStage()` inside a MongoDB transaction.
- **`MODIFIED`** `server/src/validators/recruiter.validator.js`: Update `updateCandidateStageSchema` to accept canonical stage keys, `reason`, and optional `overrideTerminal`.

### G. Database Changes
- **`MODIFIED`** `server/src/models/Application.js`: Expand `status` enum to `['applied', 'screening', 'shortlisted', 'assessment', 'interview', 'offer', 'hired', 'rejected', 'withdrawn']`, add `currentStageId: String`, `rejectionReason: String`, `hiredAt: Date`, `offerDetails: { salary, joiningDate, expiresAt, acceptedAt }`.
- **`NEW`** `server/src/db/migrations/001_normalize_application_stages.js`: Backfills existing applications to canonical stage keys.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `PATCH` | `/api/recruiter/candidates/:id/stage` | `MODIFIED` | State-machine validated stage transition | Recruiter (job owner) |
| `POST` | `/api/recruiter/candidates/bulk-stage` | `NEW` | Transition multiple selected candidates atomically | Recruiter (job owner) |

### I. Technology and Dependencies
- Existing Mongoose + Zod.

### J. Implementation Steps
1. Update `Application.js` schema and run normalization migration script.
2. Implement `pipelineStateMachine.js` with transition rules and unit tests.
3. Update `updateCandidateStage` and add `bulkUpdateStage` in `recruiter.controller.js`.
4. Update Student and Recruiter UI stage badges and progress steppers.

### K. Testing Requirements
- Unit tests for every valid and invalid state transition (including `Withdrawn` immutability).
- Integration test verifying `bulk-stage` enforces job ownership for every application ID (no partial IDOR bypass).

### L. Acceptance Criteria
- All 8 recruitment stages + `Withdrawn` work across backend API, student progress tracker, and recruiter views.
- Invalid transitions return HTTP `400` with `code: 'INVALID_STAGE_TRANSITION'`.

### M. Dependencies
- Depends on **1.3** (Database Optimization & transactions).

### N. Resume Value
Demonstrates domain state-machine design, atomic bulk operations, and backwards-compatible schema migration.

---

## 3.2 Configurable Hiring Stages — ✅ COMPLETED

> **Implementation Summary (Verified):**
> - **Model (`server/src/models/HiringPipeline.js`):** Added `HiringPipeline` schema (`id`, `recruiterId`, `jobId`, `sourceTemplateId`, `name`, `isDefault`, `stages[]` with server-generated `stageId`, `name`, `canonicalCategory`, `order`, hex `color`, `isTerminal`, `allowedNextStageIds`, `autoNotifyCandidate`) with `{ recruiterId: 1, jobId: 1 }` and `{ recruiterId: 1, isDefault: 1 }` indexes registered across 16 models in `syncIndexes.js`. Added `pipelineId` to `Job.js`.
> - **Service & APIs (`pipelineService.js`, `pipeline.controller.js`, `pipeline.routes.js`, `recruiter.routes.js`, `pipeline.validator.js`):** Implemented `GET /api/recruiter/pipelines`, `POST /api/recruiter/pipelines`, `PUT /api/recruiter/pipelines/:id`, `GET /api/recruiter/jobs/:jobId/pipeline`, and `PUT /api/recruiter/jobs/:jobId/pipeline` with strict Zod validation, ownership checks, independent job-specific cloning (never mutating source templates), idempotent legacy job default-pipeline initialization, and HTTP `409 STAGE_HAS_ACTIVE_CANDIDATES` protection with optional transactional `stageMigrations`.
> - **Dynamic State Machine (`server/src/services/pipelineStateMachine.js`, `88.03%` line coverage):** Resolves transitions dynamically from the job's assigned `HiringPipeline`, separates custom `stageId` (`currentStageId`) from `canonicalCategory` (`status` + `Job.stageCounts` for unbroken analytics), honors `autoNotifyCandidate`, rejects unknown or foreign-pipeline `stageId`s, and preserves Phase 3.1 fallback + `withdrawn` protections.
> - **Frontend (`PipelineBuilderModal.jsx`, `pipelineDefaults.js`, `RecruiterJobCreate.jsx`, `RecruiterJobDetail.jsx`, `recruiterService.js`):** Built `@dnd-kit/sortable` + keyboard-accessible Pipeline Builder modal supporting add/rename/color/category/transitions/terminal/auto-notify/reorder/confirmed-delete and server conflict display; integrated template selection, preview, customization, and per-job editing into Job Create and Job Detail.
> - **Verification:** 21/21 backend suites (158/158 tests, 81.95% lines / 79.96% statements), 17/17 frontend suites (78/78 tests, 73.39% lines), 0 ESLint errors, clean Vite build, 16-model / 33-index dry-run passed, 95/95 OpenAPI 3.1 routes covered (`100%`).

### A. Objective
Allow recruiters to define custom hiring pipelines per company or per job (e.g., adding "Portfolio Review" or "System Design Round", reordering stages, and defining allowed stage transitions) while preserving canonical analytics mapping.

### B. Current Implementation
- Stage lists are hardcoded in `RecruiterCandidates.jsx` (`STAGE_TABS`) and `Application.js`.

### C. Existing Limitations
- Different roles (e.g., Design Intern vs. Senior Backend Engineer) require different hiring steps, which a rigid global enum cannot represent.

### D. Proposed Implementation
1. Introduce a `HiringPipeline` Mongoose model where each stage has `{ stageId, name, canonicalCategory, order, color, isTerminal, allowedNextStageIds[], autoNotifyCandidate }`.
2. Provide a default 8-stage system template cloned when a recruiter creates a job, with a **Pipeline Builder UI** in `RecruiterJobCreate.jsx` / `RecruiterJobDetail.jsx` to add, rename, or reorder stages.
3. Prevent deleting a stage that currently has active candidates (require migrating candidates to another stage first).

### E. Frontend Changes
- **`NEW`** `src/components/recruiter/PipelineBuilderModal.jsx`: Drag-reorderable stage editor (add/rename/color/toggle auto-notify) linked to canonical categories (`applied`, `screening`, `assessment`, `interview`, `offer`, `hired`, `rejected`).
- **`MODIFIED`** `src/pages/recruiter/RecruiterJobCreate.jsx` & `RecruiterJobDetail.jsx`: Select a saved pipeline template or customize stages per job.

### F. Backend Changes
- **`NEW`** `server/src/controllers/pipeline.controller.js` & `server/src/routes/pipeline.routes.js` (mounted under `/api/recruiter/pipelines`).
- **`MODIFIED`** `server/src/services/pipelineStateMachine.js`: Validate transitions dynamically against the job's assigned `HiringPipeline`.

### G. Database Changes
- **`NEW`** `server/src/models/HiringPipeline.js`: `{ id, recruiterId, jobId (nullable for templates), name, isDefault, stages: [{ stageId, name, canonicalCategory, order, color, isTerminal, allowedNextStageIds[], autoNotifyCandidate }] }` with index `{ recruiterId: 1, jobId: 1 }`.
- **`MODIFIED`** `server/src/models/Job.js`: Add `pipelineId: String`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/recruiter/pipelines` | `NEW` | List recruiter's pipeline templates | Recruiter |
| `POST` | `/api/recruiter/pipelines` | `NEW` | Create custom pipeline template | Recruiter |
| `PUT` | `/api/recruiter/pipelines/:id` | `NEW` | Update/reorder stages (validates no orphaned candidates) | Recruiter (owner) |
| `GET` | `/api/recruiter/jobs/:jobId/pipeline` | `NEW` | Fetch active pipeline for a specific job | Recruiter (owner) |

### I. Technology and Dependencies
- Existing Mongoose + `@dnd-kit/sortable` (shared with 3.3 Kanban).

### J. Implementation Steps
1. Create `HiringPipeline.js` model and default 8-stage template factory.
2. Implement pipeline CRUD controller with active-candidate deletion guards.
3. Update `pipelineStateMachine.js` to resolve transitions from the job's `HiringPipeline`.
4. Build `PipelineBuilderModal.jsx` and attach to `RecruiterJobCreate.jsx` and `RecruiterJobDetail.jsx`.

### K. Testing Requirements
- Integration tests verifying custom stage creation, reordering, transition enforcement, and HTTP 409 block when attempting to delete an occupied stage.

### L. Acceptance Criteria
- Recruiters can create, save, reuse, and customize per-job hiring pipelines without breaking global funnel analytics (via `canonicalCategory` mapping).

### M. Dependencies
- Depends on **3.1** (Advanced Recruitment Pipeline).

### N. Resume Value
Demonstrates multi-tenant configurable workflow architecture and preserving BI analytics integrity across user-defined schemas.

---

## 3.3 Kanban Recruitment Board — ✅ COMPLETED

> **Implementation Summary (Verified):**
> - **Backend Board API (`GET /api/recruiter/jobs/:jobId/board`):** Implemented `getJobBoard` in `server/src/controllers/recruiter.controller.js`, mounted in `server/src/routes/recruiter.routes.js`, and documented in OpenAPI 3.1 (`96/96` = 100% route coverage). Resolves the job's assigned `HiringPipeline` (or idempotently initializes default pipeline for legacy jobs), fetches applications + minimal `StudentProfile` enrichments in 2 batched `.lean()` queries (zero N+1, never fabricates match scores), and groups candidate cards dynamically by `currentStageId`.
> - **Database Index:** Added `{ jobId: 1, currentStageId: 1, updatedAt: -1 }` compound index to `server/src/models/Application.js` (verified across 16 models / 39 indexes in `db:indexes:dry-run`).
> - **Kanban Components:** Created `KanbanBoard.jsx`, `KanbanColumn.jsx`, `CandidateKanbanCard.jsx`, `BulkActionToolbar.jsx`, and pure `src/utils/kanbanHelpers.js` using `@dnd-kit/core` (`PointerSensor`, `TouchSensor`, `KeyboardSensor`, accessible screen-reader announcements, drag handles, and `DragOverlay`).
> - **Optimistic Drag-and-Drop & Bulk Actions:** Dragging a card updates columns and counts optimistically, calls `PATCH /api/recruiter/candidates/:id/stage`, reconciles with authoritative backend response, and rolls back cleanly on any 400/403/404/409/network error (prompting for a required rejection reason when dropping onto `Rejected`). `BulkActionToolbar` submits all selected applications (10+ supported) in a single atomic `POST /api/recruiter/candidates/bulk-stage` call with full rollback on failure.
> - **Recruiter Pages (`RecruiterCandidates.jsx`, `RecruiterJobDetail.jsx`, `recruiterService.js`):** Added List View / Kanban Board switcher preserving job context, plus client-side name, skill, and min match-score filters.
> - **Socket.IO Note:** Phase 5.3 Socket.IO infrastructure is not yet implemented; live multi-recruiter WebSocket synchronization remains deferred to Phase 5.3. Board state helpers (`kanbanHelpers.js`) are structured for drop-in real-time reconciliation once Phase 5.3 is built.
> - **Verification:** 22/22 backend suites (161/161 tests, 82.04% lines / 80.04% statements), 18/18 frontend suites (82/82 tests, 73.39% lines), 0 ESLint errors, clean Vite build, 16-model / 39-index dry-run passed, 96/96 OpenAPI 3.1 routes validated.

### A. Objective
Build an interactive, accessible drag-and-drop Kanban recruitment board enabling recruiters to visually manage candidate pipelines, filter cards, execute bulk operations, and receive live updates.

### B. Current Implementation
- `src/pages/recruiter/RecruiterCandidates.jsx` renders a vertical list with tab filters (`STAGE_TABS`) and a side detail panel.

### C. Existing Limitations
- Recruiters cannot visualize pipeline bottlenecks across all stages at once, drag candidates between columns, or batch-move/batch-reject multiple candidates.

### D. Proposed Implementation
1. Add a **View Switcher (`List View` | `Kanban Board`)** in `RecruiterCandidates.jsx` and `RecruiterJobDetail.jsx` using `@dnd-kit/core` and `@dnd-kit/sortable`.
2. Render columns dynamically from the job's `HiringPipeline` (3.2), displaying candidate cards with avatar, match score badge, top skills, applied date, and quick-action checkboxes for bulk actions.
3. Implement optimistic UI updates on drag-drop: immediately move card to target column, call `PATCH /api/recruiter/candidates/:id/stage`, and smoothly roll back with an error toast if the server rejects the transition.
4. Integrate with Socket.IO (Phase 5.3) so concurrent recruiters on the same job see live card moves.

### E. Frontend Changes
- **`NEW`** `src/components/recruiter/KanbanBoard.jsx`, `KanbanColumn.jsx`, `CandidateKanbanCard.jsx`, `BulkActionToolbar.jsx`.
- **`MODIFIED`** `src/pages/recruiter/RecruiterCandidates.jsx`: Add List/Kanban toggle, multi-select checkboxes, stage/match-score filters, and bulk move/reject actions.

### F. Backend Changes
- **`MODIFIED`** `server/src/controllers/recruiter.controller.js`: Add `GET /api/recruiter/jobs/:jobId/board` returning pipeline columns + grouped candidate cards with counts in a single round trip.

### G. Database Changes
- Uses `Application` (`{ jobId: 1, currentStageId: 1, updatedAt: -1 }` index) and `HiringPipeline`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/recruiter/jobs/:jobId/board` | `NEW` | Fetch Kanban columns & grouped candidate cards | Recruiter (owner) |
| `POST` | `/api/recruiter/candidates/bulk-stage` | `MODIFIED` | Execute bulk drag/toolbar stage moves | Recruiter (owner) |

### I. Technology and Dependencies
- `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` (modern, lightweight, keyboard-accessible React 19 drag-and-drop).

### J. Implementation Steps
1. Add `GET /api/recruiter/jobs/:jobId/board` endpoint.
2. Build `KanbanBoard`, `KanbanColumn`, `CandidateKanbanCard`, and `BulkActionToolbar` with keyboard accessibility.
3. Wire optimistic drag-and-drop with rollback on API error.
4. Add search, match-score threshold, and skill filters on the board.

### K. Testing Requirements
- React Testing Library tests verifying optimistic move, rollback on 400 error, and bulk selection toolbar actions.
- Accessibility check verifying keyboard drag-and-drop and ARIA labels.

### L. Acceptance Criteria
- Dragging a candidate card updates stage in MongoDB, logs audit history, and rolls back cleanly on invalid transitions.
- Bulk moving 10+ candidates completes in a single API request.

### M. Dependencies
- Depends on **3.2** (Configurable Hiring Stages). Enhanced by **5.3** (Socket.IO live sync).

### N. Resume Value
Demonstrates complex interactive React state management, optimistic UI with rollback, keyboard-accessible drag-and-drop, and batch API design.

---

## 3.4 Assessment Management — ✅ COMPLETED

> **Completed & Verified (2027-01-02):** Implemented `Assessment` & `AssessmentSubmission` models (with unique `{ assessmentId: 1, applicationId: 1 }` and query indexes synced across 18 models / 36 indexes), `assessmentService.js`, `assessment.controller.js`, `assessment.routes.js` (`/api/assessments`, 6 endpoints, `102/102` OpenAPI 3.1 route coverage), `assessment.validator.js` (strict Zod + executable URL blocking), `assessmentAssigned` / `assessmentGraded` email templates & idempotent dispatch, server-authoritative deadline enforcement (`now <= dueAt`) & pass/fail evaluation with safe `pipelineStateMachine` auto-advancement, `AssessmentManagerModal.jsx`, `AssessmentGradingDrawer.jsx`, `StudentAssessments.jsx` (`/student/assessments`), and full backend (`23/23` files, `164/164` tests, `81.64%` lines) + frontend (`19/19` files, `85/85` tests, `73.21%` lines) verification.

### A. Objective
Enable recruiters to create role-specific technical or case-study assessments, assign them to candidates with deadlines, collect submissions, grade results with rubrics, and optionally trigger automatic pipeline transitions.

### B. Current Implementation
- No assessment models, routes, or UI components exist.

### C. Existing Limitations
- Recruiters must manage coding challenges or design tasks off-platform (email/Google Forms), losing tracking, deadlines, and centralized evaluation history.

### D. Proposed Implementation
1. **Recruiter Assessment Authoring:** Create reusable assessments per job (`title`, `type: 'coding'|'design'|'case_study'|'mcq'`, `instructions`, `resourceLinks[]`, `maxScore`, `passingScore`, `defaultDeadlineDays`, `autoAdvanceOnPass`).
2. **Candidate Assignment & Submission:** Assign to one or more candidates (auto-transitioning stage to `assessment` and sending email/notification). Students view assigned assessments in a new Student Assessments panel, submit a repo/Figma/PDF link + notes before `dueAt`.
3. **Evaluation & Pipeline Trigger:** Recruiters grade submissions (`score`, `rubricBreakdown`, `feedback`, `passed`). If `autoAdvanceOnPass` is enabled and `score >= passingScore`, automatically transition candidate to `interview` (or next configured stage).

### E. Frontend Changes
- **`NEW`** `src/components/recruiter/AssessmentManagerModal.jsx` & `AssessmentGradingDrawer.jsx`: Create, assign, and grade assessments from `RecruiterJobDetail.jsx` / `RecruiterCandidates.jsx`.
- **`NEW`** `src/pages/student/StudentAssessments.jsx` (route `/student/assessments`): Lists pending/submitted/graded assessments with countdown timers and submission form.
- **`MODIFIED`** `src/services/recruiterService.js` & `src/services/studentService.js`: Add assessment API methods.

### F. Backend Changes
- **`NEW`** `server/src/controllers/assessment.controller.js` & `server/src/routes/assessment.routes.js` (mounted at `/api/assessments`).
- **`MODIFIED`** `server/src/templates/emailTemplates.js`: Add `assessmentAssigned` and `assessmentGraded` templates.

### G. Database Changes
- **`NEW`** `server/src/models/Assessment.js`: `{ id, jobId, recruiterId, title, type, instructions, maxScore, passingScore, defaultDeadlineDays, autoAdvanceOnPass, createdAt }`.
- **`NEW`** `server/src/models/AssessmentSubmission.js`: `{ id, assessmentId, applicationId, studentId, recruiterId, status: 'assigned'|'submitted'|'graded'|'expired', submissionUrl, submissionNotes, submittedAt, dueAt, score, feedback, passed, gradedBy, gradedAt }` with unique compound index `{ assessmentId: 1, applicationId: 1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/assessments` | `NEW` | Create assessment for a job | Recruiter |
| `POST` | `/api/assessments/:id/assign` | `NEW` | Assign assessment to candidate(s) | Recruiter |
| `GET` | `/api/assessments/student` | `NEW` | List student's assigned assessments | Student |
| `POST` | `/api/assessments/submissions/:id/submit` | `NEW` | Submit candidate work before deadline | Student (owner) |
| `PATCH` | `/api/assessments/submissions/:id/grade` | `NEW` | Grade submission & optionally auto-advance stage | Recruiter (owner) |

### I. Technology and Dependencies
- Existing Mongoose, Zod, `emailService.js`.

### J. Implementation Steps
1. Create `Assessment` and `AssessmentSubmission` models.
2. Implement assessment CRUD, assignment, submission (with deadline enforcement), and grading endpoints.
3. Wire automatic pipeline advancement when `autoAdvanceOnPass` is true.
4. Build Recruiter management/grading UI and `StudentAssessments.jsx`.

### K. Testing Requirements
- Integration tests verifying late submissions after `dueAt` are rejected, cross-student submission access returns 403, and passing score triggers stage transition when configured.

### L. Acceptance Criteria
- End-to-end flow (create -> assign -> student submit -> recruiter grade -> optional stage advance) works with email/in-app notifications and audit trail logging.

### M. Dependencies
- Depends on **3.1** (Advanced Recruitment Pipeline).

### N. Resume Value
Demonstrates deadline-enforced workflow state management, rule-driven stage automation, and cross-role assignment architecture.

---

## 3.5 Advanced Interview Management — ✅ COMPLETED

> **Completed & Verified (2027-01-02):** Implemented standalone `Interview` model (`{ applicationId: 1, roundNumber: 1 }`, `{ recruiterId: 1, scheduledAt: 1 }`, `{ studentId: 1, scheduledAt: 1 }` synced across 19 models / 39 indexes), idempotent legacy migration `002_migrate_legacy_interviews.js` (`npm --prefix server run db:migrate:interviews`), pure Node.js RFC 5545 `icsGenerator.js` (`95.38%` lines), `interviewService.js` (`91.66%` lines) with overlap conflict detection (`409 INTERVIEW_SCHEDULE_CONFLICT`), non-destructive reschedule history, structured 1–5 rubric feedback, strict backend student-feedback redaction, `.ics` email attachments, `/api/interviews` (6 endpoints, `108/108` OpenAPI 3.1 route coverage), backward-compatible `POST /api/recruiter/candidates/:id/interview` delegation, `InterviewRoundsPanel.jsx`, `InterviewFeedbackModal.jsx`, and student `.ics` schedule views in `StudentApplications.jsx` & `StudentDashboard.jsx`. Verified with `24/24` backend files (`168/168` tests, `82.25%` lines) and `20/20` frontend files (`88/88` tests, `73.21%` lines).

### A. Objective
Replace the single embedded `Application.interview` object with a full multi-round interview management system supporting round templates, interviewer assignment, scheduling/rescheduling with conflict checks, structured evaluation rubrics, and complete interview history.

### B. Current Implementation
- `server/src/models/Application.js` embeds a single `interview` object (`{ id, date, time, mode, link, instructions, scheduledAt }`).
- `POST /api/recruiter/candidates/:id/interview` overwrites the single interview object.

### C. Existing Limitations
- Scheduling Round 2 overwrites Round 1 history.
- No interviewer assignment, duration tracking, conflict detection, or structured scorecards/rubrics (`Technical`, `Problem Solving`, `Communication`, `Recommendation`).

### D. Proposed Implementation
1. Promote interviews to a standalone `Interview` collection linked to `applicationId`, supporting unlimited ordered rounds (`roundNumber`, `roundName`, `scheduledAt`, `durationMinutes`, `timezone`, `mode`, `meetingLink`, `interviewers[]`, `status: 'scheduled'|'completed'|'cancelled'|'rescheduled'|'no_show'`).
2. Add structured `feedback` subdocument (`criteriaScores: [{ criterion, score (1-5), comment }]`, `overallRating`, `recommendation: 'strong_hire'|'hire'|'neutral'|'no_hire'`, `summary`, `submittedAt`).
3. Include scheduling conflict detection (warn if recruiter already has an overlapping interview) and `.ics` calendar invite attachment generation in interview emails.

### E. Frontend Changes
- **`NEW`** `src/components/recruiter/InterviewRoundsPanel.jsx` & `InterviewFeedbackModal.jsx`: Manage multiple rounds, reschedule with reason, and submit structured 1–5 rubric scorecards inside `RecruiterCandidates.jsx`.
- **`MODIFIED`** `src/pages/student/StudentApplications.jsx` & `StudentDashboard.jsx`: Show upcoming multi-round interview schedule with "Add to Calendar (.ics)" download button.

### F. Backend Changes
- **`NEW`** `server/src/controllers/interview.controller.js` & `server/src/routes/interview.routes.js` (mounted at `/api/interviews`).
- **`NEW`** `server/src/utils/icsGenerator.js`: Generates standards-compliant RFC 5545 `.ics` calendar files for interview invites.
- **`MODIFIED`** `server/src/controllers/recruiter.controller.js`: Keep `POST /api/recruiter/candidates/:id/interview` backwards-compatible by delegating to `Interview` model.

### G. Database Changes
- **`NEW`** `server/src/models/Interview.js`: `{ id, applicationId, jobId, studentId, recruiterId, roundNumber, roundName, scheduledAt (Date), durationMinutes, timezone, mode, meetingLink, instructions, interviewers: [{ name, email, role }], status, rescheduleHistory[], feedback: { criteriaScores[], overallRating, recommendation, summary, submittedBy, submittedAt } }` with indexes `{ applicationId: 1, roundNumber: 1 }` and `{ recruiterId: 1, scheduledAt: 1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/interviews` | `NEW` | Schedule a new interview round (checks conflicts) | Recruiter |
| `GET` | `/api/interviews/application/:applicationId` | `NEW` | Fetch all rounds & feedback for an application | Recruiter / Student (feedback hidden from student) |
| `PATCH` | `/api/interviews/:id/reschedule` | `NEW` | Reschedule round, record history & re-notify | Recruiter |
| `POST` | `/api/interviews/:id/feedback` | `NEW` | Submit structured rubric evaluation | Recruiter |
| `GET` | `/api/interviews/:id/ics` | `NEW` | Download RFC 5545 `.ics` calendar invite | Recruiter / Student (owner) |

### I. Technology and Dependencies
- Existing Mongoose + pure Node.js RFC 5545 `.ics` generator (or `ics` npm package).

### J. Implementation Steps
1. Create `Interview.js` model and migrate any legacy `Application.interview` records.
2. Implement multi-round scheduling, conflict checking, rescheduling, and rubric feedback endpoints.
3. Implement `.ics` generator and attach calendar invites to interview emails.
4. Build `InterviewRoundsPanel.jsx`, `InterviewFeedbackModal.jsx`, and student calendar view.

### K. Testing Requirements
- Security test verifying **internal interviewer feedback/rubric scores are strictly stripped** when a student fetches their interview details.
- Integration test verifying overlapping interview conflict detection and reschedule history persistence.

### L. Acceptance Criteria
- Recruiters can schedule, reschedule, and evaluate multiple interview rounds per candidate without losing prior rounds.
- Students receive `.ics` invites and never see internal recruiter scorecards.

### M. Dependencies
- Depends on **3.1** (Advanced Recruitment Pipeline).

### N. Resume Value
Demonstrates relational entity normalization in MongoDB, role-based field redaction, conflict-detection queries, and RFC 5545 calendar integration.

---

## 3.6 Recruitment Automation

### A. Objective
Automate repetitive recruitment communications and lifecycle maintenance using an internal domain event bus covering stage transitions, upcoming interview reminders, approaching application deadlines, and auto-closing expired jobs.

### B. Current Implementation
- `server/src/controllers/recruiter.controller.js` manually calls `notificationStore.createNotification` and `emailService.sendStatusChangeEmail` inline inside controllers.
- No scheduled reminders or automatic job-expiration workflows exist.

### C. Existing Limitations
- Controllers are tightly coupled to notification/email side effects.
- Jobs with past `closesOn` dates remain `'Active'` indefinitely, and candidates receive no 24-hour/1-hour interview reminders.

### D. Proposed Implementation
1. **Domain Event Bus (`recruitmentEvents.js`):** Decouple controllers by emitting typed events (`APPLICATION_SUBMITTED`, `STAGE_CHANGED`, `INTERVIEW_SCHEDULED`, `INTERVIEW_RESCHEDULED`, `ASSESSMENT_ASSIGNED`, `JOB_EXPIRED`).
2. **Automated Listeners:** Subscribe notification dispatcher, email workflow dispatcher (respecting pipeline stage `autoNotifyCandidate` flag and recruiter templates), and audit logger to the event bus.
3. **Scheduled Automation Jobs:** Run periodic sweeps (node-cron initially, upgraded to BullMQ repeatable jobs in Phase 5.2) for:
   - 24-hour and 1-hour interview reminders (idempotent via `reminderSentFlags`).
   - 48-hour assessment deadline reminders.
   - Auto-closing jobs past `applicationDeadline` with recruiter notification.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/recruiter/RecruiterSettings.jsx`: Add toggles to enable/disable automated candidate stage emails and interview reminders.

### F. Backend Changes
- **`NEW`** `server/src/events/recruitmentEvents.js`: Typed Node `EventEmitter` bus + registered automation listeners.
- **`NEW`** `server/src/services/recruitmentScheduler.js`: Periodic checks for interview reminders, assessment deadlines, and job expirations.
- **`MODIFIED`** `server/src/controllers/recruiter.controller.js` & `job.controller.js`: Emit domain events instead of calling email/notification services inline.

### G. Database Changes
- **`MODIFIED`** `server/src/models/Interview.js`: Add `remindersSent: { h24: Boolean, h1: Boolean }`.
- **`MODIFIED`** `server/src/models/Job.js`: Ensure `applicationDeadline: Date` is indexed (`{ status: 1, applicationDeadline: 1 }`).

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `PUT` | `/api/recruiter/settings/automation` | `NEW` | Configure recruiter automation preferences | Recruiter |

### I. Technology and Dependencies
- Node.js native `events` module; `node-cron` (replaced by BullMQ repeatable jobs in Phase 5.2).

### J. Implementation Steps
1. Build `recruitmentEvents.js` and register notification, email, and audit listeners.
2. Refactor controllers to emit domain events.
3. Implement `recruitmentScheduler.js` with idempotent reminder flags (`remindersSent`) so reminders never fire twice.
4. Add automation preferences UI in `RecruiterSettings.jsx`.

### K. Testing Requirements
- Unit tests verifying emitting `STAGE_CHANGED` triggers notification, email, and audit log listeners (and respects `autoNotifyCandidate = false`).
- Integration test verifying expired jobs auto-transition to `'Closed'` and reminders are idempotent.

### L. Acceptance Criteria
- Stage transitions, interview reminders, and job expirations execute automatically and idempotently without duplicating emails.

### M. Dependencies
- Depends on **3.1**, **3.4**, and **3.5**. Scales horizontally via **5.2** (BullMQ).

### N. Resume Value
Demonstrates event-driven architecture (EDA), decoupling side effects from HTTP controllers, and idempotent scheduled workflow automation.

---

## 3.7 Candidate History and Audit Trail

### A. Objective
Provide a unified, chronological, immutable activity timeline for every candidate application combining stage transitions, recruiter notes, assessment events, interview scheduling/feedback, and automated emails.

### B. Current Implementation
- `Application.js` stores basic `timeline[]` (`{ status, date, note }`) and `notes[]`, while `AuditLog.js` stores platform-level security/admin actions.

### C. Existing Limitations
- Timeline entries lack actor identity (`actorId`, `actorName`, `actorRole`), structured before/after diffs (`fromStage` -> `toStage`), and unified visibility of assessments, interviews, and recruiter actions.

### D. Proposed Implementation
1. Standardize `Application.activityTimeline[]` (or dedicated `ApplicationActivity` collection for high-volume jobs) recording `{ id, eventType, actorId, actorName, actorRole, summary, diff: { from, to }, metadata, visibility: 'recruiter_only'|'shared', timestamp }`.
2. Automatically append immutable timeline entries via `recruitmentEvents.js` (3.6) for every stage change, note added, assessment assigned/submitted/graded, interview scheduled/rescheduled/evaluated, and email dispatched.
3. Render a filterable chronological timeline in `RecruiterCandidates.jsx` (full view) and a sanitized candidate-safe timeline (`visibility === 'shared'`) in `StudentApplications.jsx`.

### E. Frontend Changes
- **`NEW`** `src/components/recruiter/CandidateActivityTimeline.jsx`: Chronological vertical timeline with event-type filters (`All`, `Stages`, `Interviews`, `Assessments`, `Notes`) and actor avatars.
- **`MODIFIED`** `src/pages/student/StudentApplications.jsx`: Render shared candidate-visible milestones cleanly.

### F. Backend Changes
- **`NEW`** `server/src/services/applicationTimelineService.js`: Appends immutable activity records and enforces role-based visibility filtering (`shared` vs `recruiter_only`).
- **`MODIFIED`** `server/src/routes/recruiter.routes.js`: Expose `GET /api/recruiter/candidates/:id/timeline`.

### G. Database Changes
- **`NEW`** `server/src/models/ApplicationActivity.js`: `{ id, applicationId, jobId, eventType, actorId, actorName, actorRole, summary, diff, metadata, visibility, createdAt }` with compound index `{ applicationId: 1, createdAt: -1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/recruiter/candidates/:id/timeline` | `NEW` | Full candidate audit timeline (filterable by `eventType`) | Recruiter (owner) / Admin |
| `GET` | `/api/applications/:id` | `MODIFIED` | Returns candidate-visible (`shared`) timeline milestones | Student (owner) |

### I. Technology and Dependencies
- Existing Mongoose + `recruitmentEvents.js` (3.6).

### J. Implementation Steps
1. Create `ApplicationActivity.js` model.
2. Build `applicationTimelineService.js` and subscribe it to `recruitmentEvents.js`.
3. Expose `GET /api/recruiter/candidates/:id/timeline` and update `GET /api/applications/:id`.
4. Build `CandidateActivityTimeline.jsx` and embed in `RecruiterCandidates.jsx`.

### K. Testing Requirements
- Security test confirming `recruiter_only` notes and internal rubric comments are never returned in student application timeline responses.
- Integration test confirming every ATS mutation produces an immutable timeline entry with accurate `from`/`to` diff.

### L. Acceptance Criteria
- Every application displays a complete, tamper-evident chronological trail of all hiring actions with strict visibility separation between recruiters and students.

### M. Dependencies
- Depends on **3.1**, **3.4**, **3.5**, and **3.6**.

### N. Resume Value
Demonstrates enterprise audit-trail engineering, event-sourced activity logs, and strict role-based data visibility boundaries.

---

# Phase 4: AI Career Assistant and Intelligent Recruiter Tools

**Phase Objective:** Introduce high-value, responsibly governed AI capabilities for both students (Career Assistant, Resume Improvement, Interview Prep, Mock Interviews) and recruiters (Explainable Candidate Ranking, Job Description Analyzer), all built on a unified, provider-agnostic, cost-controlled LLM architecture.

**Problems Addressed:**
- Students lack interactive, profile-aware career mentorship, job-specific resume critique, and interview practice inside SkillBridge.
- Recruiters manually read raw resumes and unstructured job descriptions without explainable ranking or requirement extraction.
- Direct ad-hoc LLM calls risk vendor lock-in, runaway token costs, prompt injection, and opaque hiring bias.

**Phase Expected Outcome:** A unified LLM Gateway (`4.7`) powering 6 transparent, rate-limited, human-in-the-loop AI tools with strict token/cost telemetry, manual recruiter overrides, and fairness monitoring.

> **Implementation Dependency Note:** Implement **4.7 LLM Integration Architecture** first so 4.1–4.6 share a single provider abstraction, prompt registry, rate limiter, and token budget tracker.

---

## 4.1 AI Career Assistant

### A. Objective
Provide students with a profile-aware conversational AI Career Assistant capable of answering career questions, analyzing saved/target jobs, suggesting career paths, and recommending actionable next steps grounded in the student's actual `StudentProfile` and `Application` history.

### B. Current Implementation
- No AI chat or conversational assistant exists anywhere in the frontend or backend.

### C. Existing Limitations
- Students must leave SkillBridge for external chatbots that have no awareness of their SkillBridge profile, skills, skill gaps, or active applications.

### D. Proposed Implementation
1. **Grounded Context Builder:** Assemble a token-budgeted context snapshot from the student's `StudentProfile` (skills, education, projects, experience), recent `Application` statuses, and optional attached `Job` ID.
2. **Multi-Turn Persistent Chat:** Store conversations in `AIConversation` with sliding-window history summarization to keep token usage bounded.
3. **Streaming Responses (SSE):** Stream assistant tokens over Server-Sent Events (`text/event-stream`) for responsive UX, with quick-prompt chips ("Evaluate my fit for this role", "Suggest 3 portfolio projects", "Career paths for my skills").

### E. Frontend Changes
- **`NEW`** `src/pages/student/StudentCareerAssistant.jsx` (route `/student/assistant`): Chat workspace with thread sidebar, quick-prompt chips, optional "Attach Job Context" selector, markdown renderer, and streaming response UI.
- **`NEW`** `src/services/aiService.js`: Centralized frontend client for all Phase 4 AI endpoints (including SSE stream reader).

### F. Backend Changes
- **`NEW`** `server/src/services/ai/careerAssistantService.js`: Context assembly, prompt injection guardrails, conversation persistence, and streaming completion via `llmGateway` (4.7).
- **`NEW`** `server/src/controllers/ai.controller.js` & `server/src/routes/ai.routes.js` (mounted at `/api/ai`).

### G. Database Changes
- **`NEW`** `server/src/models/AIConversation.js`: `{ id, userId, title, attachedJobId, messages: [{ role: 'user'|'assistant', content, createdAt }], tokenCount, updatedAt }` with index `{ userId: 1, updatedAt: -1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/ai/conversations` | `NEW` | List student's AI chat threads | Student |
| `POST` | `/api/ai/conversations` | `NEW` | Create new chat thread | Student |
| `POST` | `/api/ai/conversations/:id/messages` | `NEW` | Send message & stream profile-aware AI response (SSE) | Student (owner, AI rate-limited) |
| `DELETE` | `/api/ai/conversations/:id` | `NEW` | Delete conversation thread | Student (owner) |

### I. Technology and Dependencies
- Unified `llmGateway` (4.7), `react-markdown` + `rehype-sanitize` (safe frontend Markdown rendering without XSS).

### J. Implementation Steps
1. Create `AIConversation.js` model.
2. Build `careerAssistantService.js` with student context builder, prompt-injection system guardrails, and SSE streaming.
3. Expose `/api/ai/conversations` endpoints protected by `requireRole('student')` and AI rate limits.
4. Build `StudentCareerAssistant.jsx` with sanitized Markdown rendering and job-context attachment.

### K. Testing Requirements
- Integration tests with mocked `llmGateway` verifying context injection, thread ownership isolation (IDOR), and graceful fallback on provider timeout.
- Security test verifying XSS payloads in AI responses are stripped by `rehype-sanitize`.

### L. Acceptance Criteria
- Students can conduct multi-turn, persistent, streaming conversations grounded in their live profile and target jobs.
- Daily per-user token limits are enforced cleanly with clear UI messaging.

### M. Dependencies
- Depends on **4.7** (LLM Integration Architecture) and **2.2** (Candidate Profile Intelligence).

### N. Resume Value
Demonstrates Retrieval-Augmented context injection, Server-Sent Events (SSE) token streaming, conversation memory management, and safe Markdown rendering.

---

## 4.2 AI Resume Improvement

### A. Objective
Deliver structured, job-specific resume reviews that detect missing ATS keywords, rewrite weak bullet points into quantified impact achievements (STAR/XYZ format), and flag ATS formatting/readability issues.

### B. Current Implementation
- `StudentProfile.jsx` manages resume uploads; `SkillMatchWidget.jsx` lists missing keywords but provides no resume-content critique or bullet-point improvement.

### C. Existing Limitations
- Students cannot get tailored feedback on how well their actual resume text aligns with a specific job posting before clicking Apply.

### D. Proposed Implementation
1. Accept a student's `resumeId` (reusing extracted text from Phase 2.1 `ResumeParseJob`) and an optional `jobId`.
2. Invoke `llmGateway.generateStructured()` with a strict Zod schema returning:
   - `overallAtsScore` (0–100) + `readabilityIssues[]` (passive voice, missing metrics, section length).
   - `missingKeywords[]` (grouped by Mandatory vs. Preferred from target job).
   - `bulletImprovements[]` (`{ original, improved, rationale }` using quantified impact framing).
   - `sectionScores` (`Impact`, `Clarity`, `Keyword Alignment`, `Structure`).
3. Cache review results keyed by `(resumeTextHash, jobId)` to avoid redundant LLM spend.

### E. Frontend Changes
- **`NEW`** `src/components/profile/ResumeReviewDrawer.jsx`: Displays ATS readiness score, missing keyword chips, and side-by-side "Original vs. Improved Bullet" cards with one-click copy.
- **`MODIFIED`** `src/pages/student/StudentJobDetail.jsx` & `StudentProfile.jsx`: Add "AI Resume Review" button.

### F. Backend Changes
- **`NEW`** `server/src/services/ai/resumeReviewService.js`: Structured resume critique with hash-based caching and PII redaction (strips phone/street address before sending to LLM).
- **`MODIFIED`** `server/src/routes/ai.routes.js` & `ai.controller.js`: Add `POST /api/ai/resume-review`.

### G. Database Changes
- **`NEW`** `server/src/models/ResumeReview.js`: `{ id, userId, resumeId, jobId, textHash, result, createdAt }` with compound index `{ userId: 1, textHash: 1, jobId: 1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/ai/resume-review` | `NEW` | Generate structured general or job-specific resume critique | Student (owner) |
| `GET` | `/api/ai/resume-review/history` | `NEW` | View past resume critiques | Student |

### I. Technology and Dependencies
- `resumeTextExtractor.js` (2.1), `llmGateway` (4.7), Zod structured schema.

### J. Implementation Steps
1. Create `ResumeReview.js` model and PII scrubber utility.
2. Implement `resumeReviewService.js` with strict Zod output validation and hash caching.
3. Expose `/api/ai/resume-review` endpoints.
4. Build `ResumeReviewDrawer.jsx` and link from `StudentJobDetail.jsx` and `StudentProfile.jsx`.

### K. Testing Requirements
- Unit tests verifying PII scrubber removes phone numbers and emails prior to LLM calls.
- Integration test verifying repeated review of unchanged `(resume, job)` serves cached output with 0 LLM tokens consumed.

### L. Acceptance Criteria
- Produces structured, actionable bullet-point rewrites, missing keyword lists, and ATS readability checks within 8 seconds, with zero PII leaked to external LLM logs.

### M. Dependencies
- Depends on **2.1** (Resume Parsing) and **4.7** (LLM Integration Architecture).

### N. Resume Value
Demonstrates PII-redacted LLM pipelines, content-hash response caching for cost optimization, and structured JSON output enforcement.

---

## 4.3 AI Interview Preparation

### A. Objective
Generate tailored technical, behavioral (STAR), and HR interview preparation kits for any SkillBridge job posting, evaluate student practice answers against structured rubrics, and track weak areas over time.

### B. Current Implementation
- No interview preparation module exists.

### C. Existing Limitations
- Students who reach the `Interview` stage in SkillBridge have no structured, role-specific preparation tools tied to the exact job requirements.

### D. Proposed Implementation
1. **Question Kit Generator:** Given a `jobId` (or target role + difficulty), generate categorized questions (`Technical`, `System/Architecture`, `Behavioral/HR`, `Project Deep-Dive`) with key talking points and ideal answer rubrics.
2. **Answer Evaluator:** Students submit written answers to any question; `llmGateway` scores the answer (`Clarity`, `Technical Accuracy`, `Depth`, `STAR Structure`), provides concrete improvement tips, and tags weak topic areas on the student's prep record.

### E. Frontend Changes
- **`NEW`** `src/pages/student/StudentInterviewPrep.jsx` (route `/student/interview-prep`): Role/job selector, categorized question flashcards, practice answer editor, instant rubric feedback panel, and weak-area tracker.
- **`MODIFIED`** `src/pages/student/StudentApplications.jsx`: Add "Prepare for Interview" CTA on applications in `shortlisted` or `interview` stage.

### F. Backend Changes
- **`NEW`** `server/src/services/ai/interviewPrepService.js`: Question kit generation, answer evaluation, and weak-area aggregation.
- **`MODIFIED`** `server/src/routes/ai.routes.js` & `ai.controller.js`: Add prep kit and answer evaluation routes.

### G. Database Changes
- **`NEW`** `server/src/models/InterviewPrepKit.js`: `{ id, userId, jobId, targetRole, difficulty, questions: [{ qId, category, question, keyPoints[], userAnswer, evaluation: { score, strengths[], improvements[], weakTopics[] }, practicedAt }], createdAt }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/ai/interview-prep/generate` | `NEW` | Generate role/job-specific interview question kit | Student |
| `POST` | `/api/ai/interview-prep/:kitId/evaluate` | `NEW` | Evaluate a student's answer to a specific question | Student (owner) |
| `GET` | `/api/ai/interview-prep/weak-areas` | `NEW` | Aggregate recurring weak topics across practiced answers | Student |

### I. Technology and Dependencies
- `llmGateway` (4.7), Zod structured outputs.

### J. Implementation Steps
1. Create `InterviewPrepKit.js` model.
2. Implement question generation and rubric-based answer evaluation in `interviewPrepService.js`.
3. Add `/api/ai/interview-prep/*` endpoints.
4. Build `StudentInterviewPrep.jsx` and link from interview-stage applications.

### K. Testing Requirements
- Integration tests verifying structured question generation, answer evaluation persistence, and weak-topic aggregation.

### L. Acceptance Criteria
- Students can generate role-tailored technical + HR question kits, receive scored rubric feedback on answers, and view recurring weak areas.

### M. Dependencies
- Depends on **4.7** (LLM Integration Architecture).

### N. Resume Value
Demonstrates rubric-driven AI evaluation, domain-specific prompt engineering, and adaptive weak-area tracking.

---

## 4.4 AI Mock Interview System

### A. Objective
Build an interactive, multi-turn AI Mock Interview simulator that asks role-specific questions, dynamically probes with contextual follow-up questions based on the candidate's previous answer, and produces a comprehensive post-interview performance report.

### B. Current Implementation
- No mock interview system exists.

### C. Existing Limitations
- Static Q&A flashcards (4.3) do not simulate real conversational pressure, adaptive follow-up probing, or holistic end-of-interview scoring.

### D. Proposed Implementation
1. **Session State Machine:** `created` -> `in_progress` (configured 5–8 turns with timer) -> `completed` -> `evaluated`.
2. **Adaptive Follow-Ups:** On each turn, the interviewer prompt receives the target job, student profile, and prior transcript to either ask a targeted follow-up (if an answer was vague or interesting) or transition to the next competency area.
3. **Final Performance Report:** Upon completion, generate a structured scorecard (`Technical Depth`, `Communication`, `Problem Solving`, `Role Readiness`, `Overall Score`), question-by-question transcript annotations, and prioritized improvement plan linked to `SkillGap` (2.6).

### E. Frontend Changes
- **`NEW`** `src/pages/student/StudentMockInterview.jsx` (route `/student/mock-interview`): Setup screen (pick job/role, round type: Technical/HR/Mixed, difficulty), timed interactive interview room with progress indicator, and rich post-interview report view.

### F. Backend Changes
- **`NEW`** `server/src/services/ai/mockInterviewService.js`: Manages session lifecycle, adaptive turn generation, and final rubric synthesis.
- **`MODIFIED`** `server/src/routes/ai.routes.js` & `ai.controller.js`: Add mock interview session endpoints.

### G. Database Changes
- **`NEW`** `server/src/models/MockInterviewSession.js`: `{ id, userId, jobId, roleTitle, roundType, difficulty, maxTurns, currentTurn, status, transcript: [{ turn, speaker, content, topic, timestamp }], report: { overallScore, dimensions[], strengths[], improvements[], recommendedTopics[] }, startedAt, completedAt }` with index `{ userId: 1, createdAt: -1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/ai/mock-interviews` | `NEW` | Start a new mock interview session & get opening question | Student |
| `POST` | `/api/ai/mock-interviews/:id/respond` | `NEW` | Submit candidate answer & receive adaptive follow-up or next question | Student (owner) |
| `POST` | `/api/ai/mock-interviews/:id/complete` | `NEW` | End session & generate final performance report | Student (owner) |
| `GET` | `/api/ai/mock-interviews/:id` | `NEW` | Fetch full transcript & performance report | Student (owner) |

### I. Technology and Dependencies
- `llmGateway` (4.7), Zod schemas, Recharts (radar/bar chart for competency breakdown in report).

### J. Implementation Steps
1. Create `MockInterviewSession.js` model.
2. Implement adaptive interviewer state machine and final report evaluator in `mockInterviewService.js`.
3. Expose `/api/ai/mock-interviews/*` endpoints with turn-count caps (prevents infinite token loops).
4. Build `StudentMockInterview.jsx` setup, live interview room, and Recharts performance report.

### K. Testing Requirements
- Integration tests verifying session turn limits, adaptive follow-up persistence, and report generation upon completion.

### L. Acceptance Criteria
- Students complete a full 5–8 turn adaptive mock interview and receive a persisted, multi-dimensional scorecard with concrete improvement recommendations.

### M. Dependencies
- Depends on **4.3** (Interview Prep) and **4.7** (LLM Integration Architecture).

### N. Resume Value
Demonstrates stateful conversational AI state machines, multi-turn rubric evaluation, and bounded token-cost session design.

---

## 4.5 AI-Assisted Candidate Ranking

### A. Objective
Assist recruiters in triaging high-volume applicant pools with explainable, multi-factor candidate ranking—strictly enforcing human-in-the-loop oversight, manual score overrides, and fairness/bias monitoring.

> **Governance Requirement:** AI must **assist** recruiters with transparent decision-support signals and must **never** autonomously reject, shortlist, or decide hiring outcomes.

### B. Current Implementation
- `RecruiterCandidates.jsx` lists candidates by application date or static stage filter with basic match percentages.

### C. Existing Limitations
- Recruiters reviewing 100+ applicants for a role have no explainable way to compare resume-job semantic compatibility, required vs. preferred skill coverage, and relevant project depth.

### D. Proposed Implementation
1. **Explainable Ranking Score:** Combine Phase 2.4 `semanticMatcherService` (semantic similarity + taxonomy skill match + experience/education fit) with optional LLM-generated 3-bullet fit summary (`strengths[]`, `gaps[]`, `questionsToAsk[]`) strictly derived from **blinded, job-relevant fields only** (skills, projects, experience, education—**never** candidate name, gender, email, photo, or college prestige bias).
2. **Manual Overrides & Recruiter Feedback:** Recruiters can override ranking order, pin/star candidates, and record "Helpful / Inaccurate Ranking" feedback, logged to `AuditLog`.
3. **Fairness & Bias Monitoring:** Provide an Admin/Recruiter fairness audit view tracking score distributions and manual override rates to surface potential systematic skew.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/recruiter/RecruiterCandidates.jsx`: Add "Sort by AI Fit Score" toggle, expandable "Why this score?" explanation popover, manual priority override button, and clear human-decision disclaimer banner.

### F. Backend Changes
- **`NEW`** `server/src/services/ai/candidateRankingService.js`: Computes blinded explainable fit scores, caches per `(applicationId, jobVersion)`, and supports recruiter override persistence.
- **`MODIFIED`** `server/src/routes/recruiter.routes.js` & `recruiter.controller.js`: Add candidate ranking and override endpoints.

### G. Database Changes
- **`MODIFIED`** `server/src/models/Application.js`: Add `aiRanking: { compositeScore, semanticScore, skillScore, experienceScore, strengths[], gaps[], interviewProbes[], computedAt }`, `recruiterOverride: { overriddenScore, reason, overriddenBy, overriddenAt }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/recruiter/jobs/:jobId/ranked-candidates` | `NEW` | Retrieve explainably ranked candidates for a job | Recruiter (owner) |
| `PATCH` | `/api/recruiter/candidates/:id/ranking-override` | `NEW` | Record recruiter manual score override & feedback | Recruiter (owner) |

### I. Technology and Dependencies
- `semanticMatcherService` (2.4), `llmGateway` (4.7), `auditLogger.js`.

### J. Implementation Steps
1. Extend `Application.js` with `aiRanking` and `recruiterOverride` fields.
2. Implement `candidateRankingService.js` ensuring strict PII/demographic blinding before LLM summarization.
3. Add ranking and override endpoints with audit logging.
4. Integrate explainable score popovers and override controls in `RecruiterCandidates.jsx`.

### K. Testing Requirements
- Privacy/fairness unit test asserting candidate names, emails, and avatar URLs are completely stripped from the prompt payload sent to `llmGateway`.
- Integration test confirming AI ranking never mutates `Application.status` automatically.

### L. Acceptance Criteria
- Ranked candidates display transparent sub-scores, strengths, and gaps; recruiters can override any ranking; zero automated hiring/rejection decisions occur.

### M. Dependencies
- Depends on **2.4** (Semantic Job Matching) and **4.7** (LLM Integration Architecture).

### N. Resume Value
Demonstrates responsible/ethical AI engineering (demographic blinding, explainability, human-in-the-loop overrides, and auditability).

---

## 4.6 AI Job Description Analyzer

### A. Objective
Help recruiters convert unstructured job descriptions into clean, structured SkillBridge job listings by automatically extracting mandatory skills, preferred skills, experience expectations, work arrangement, and inclusive-language suggestions.

### B. Current Implementation
- `src/pages/recruiter/RecruiterJobCreate.jsx` requires recruiters to manually type job title, description, requirements, skills, and experience fields separately.

### C. Existing Limitations
- Recruiters paste long descriptions while leaving `skills[]` or `requirements[]` sparse, degrading downstream semantic matching (2.4) and skill gap analysis (2.6).

### D. Proposed Implementation
1. Add a **"Paste JD & Auto-Extract"** panel in `RecruiterJobCreate.jsx`.
2. Backend `jdAnalyzerService.js` sends the raw JD text to `llmGateway` (Zod-validated JSON) and normalizes extracted skills against the Skill Taxonomy (2.3) into `mandatorySkills[]` and `preferredSkills[]`, plus structured `requirements[]`, `experienceRange`, `arrangement`, and inclusive-language tips.
3. Pre-fill the job creation form for recruiter review and editing before publishing.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/recruiter/RecruiterJobCreate.jsx`: Add "Analyze Job Description with AI" modal/panel that populates form fields with reviewable highlights (Mandatory vs. Preferred skill chips).

### F. Backend Changes
- **`NEW`** `server/src/services/ai/jdAnalyzerService.js`: Structured JD extraction + taxonomy normalization.
- **`MODIFIED`** `server/src/routes/ai.routes.js` & `ai.controller.js`: Add `POST /api/ai/analyze-jd`.

### G. Database Changes
- **`MODIFIED`** `server/src/models/Job.js`: Add `mandatorySkills: [String]`, `preferredSkills: [String]` (already planned in Section E).

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/ai/analyze-jd` | `NEW` | Extract structured requirements & skills from raw JD text | Recruiter |

### I. Technology and Dependencies
- `llmGateway` (4.7), `skillTaxonomyService` (2.3), Zod.

### J. Implementation Steps
1. Add `mandatorySkills` and `preferredSkills` to `Job.js` and `job.validator.js`.
2. Build `jdAnalyzerService.js` mapping extracted skills through `skillTaxonomyService`.
3. Expose `POST /api/ai/analyze-jd` (`requireRole('recruiter')`).
4. Wire auto-fill UX in `RecruiterJobCreate.jsx`.

### K. Testing Requirements
- Integration tests verifying unstructured JD text yields normalized `mandatorySkills`, `preferredSkills`, and valid Zod-compliant `Job` payload.

### L. Acceptance Criteria
- Recruiters can paste any unstructured JD and populate a clean, taxonomy-normalized job posting in one click with full manual edit control.

### M. Dependencies
- Depends on **2.3** (Skill Taxonomy) and **4.7** (LLM Integration Architecture).

### N. Resume Value
Demonstrates structured NLP information extraction, taxonomy grounding, and recruiter productivity tooling.

---

## 4.7 LLM Integration Architecture

### A. Objective
Build a centralized, provider-agnostic LLM Gateway that governs all AI features in SkillBridge with strict API key security, Zod-validated structured outputs, versioned prompt templates, per-user rate limiting, token/cost accounting, circuit-breaking, and graceful fallbacks.

### B. Current Implementation
- No LLM integration or AI governance layer exists in `server/`.

### C. Existing Limitations
- Without a centralized gateway, individual AI features would duplicate SDK setup, leak raw prompts/errors, lack cost controls, and break if a model or provider changes.

### D. Proposed Implementation
1. **Provider Abstraction (`llmGateway.js`):** Unified interface (`generateText`, `generateStructured`, `streamChat`, `embedText`) with pluggable adapters (`OpenAIAdapter`, `GeminiAdapter`, `MockAdapter` for deterministic CI testing) selected via `AI_PROVIDER` env var.
2. **Versioned Prompt Registry (`server/src/services/ai/prompts/`):** Keep all system/user prompts versioned as dedicated modules with strict input sanitization and prompt-injection delimiters.
3. **Cost, Quota & Rate Limiting:** Dedicated AI rate limiter (`express-rate-limit` / Redis-backed in 5.1) + per-user daily token budget check before calling upstream APIs, logging every call (`userId`, `feature`, `provider`, `model`, `promptTokens`, `completionTokens`, `latencyMs`, `estimatedCostUsd`, `status`) to `AIUsageLog`.
4. **Resilience & Fallbacks:** Request timeouts (20s), exponential backoff retries on HTTP `429`/`503`, and structured `AI_SERVICE_UNAVAILABLE` error codes so core non-AI features remain 100% operational during LLM outages.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/admin/AdminReports.jsx`: Add "AI Usage & Cost Monitoring" dashboard card displaying daily token consumption, estimated spend, latency, and error rate by feature.

### F. Backend Changes
- **`NEW`** `server/src/services/ai/llmGateway.js`: Core orchestrator (quota check, retry, timeout, logging, Zod validation).
- **`NEW`** `server/src/services/ai/adapters/openaiAdapter.js`, `geminiAdapter.js`, `mockAdapter.js`.
- **`NEW`** `server/src/services/ai/prompts/index.js`: Versioned prompt registry.
- **`NEW`** `server/src/middleware/aiRateLimit.middleware.js`: Stricter per-user AI rate & daily token quota guard.

### G. Database Changes
- **`NEW`** `server/src/models/AIUsageLog.js`: `{ id, userId, role, feature, provider, model, promptTokens, completionTokens, totalTokens, estimatedCostUsd, latencyMs, status, errorCode, createdAt }` with indexes `{ userId: 1, createdAt: -1 }` and `{ feature: 1, createdAt: -1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/admin/analytics/ai-usage` | `NEW` | Token usage, cost, and latency breakdown by feature | Admin |

### I. Technology and Dependencies
- `openai` and/or `@google/genai` official SDKs (loaded only in their respective adapters), `zod` (structured output parsing & repair retry).

### J. Implementation Steps
1. Create `AIUsageLog.js` model and add `AI_PROVIDER`, `OPENAI_API_KEY` / `GEMINI_API_KEY`, `AI_DAILY_TOKEN_LIMIT` to `server/src/config/env.js`.
2. Implement `mockAdapter.js`, `openaiAdapter.js`, `geminiAdapter.js`, and `llmGateway.js`.
3. Add `aiRateLimit.middleware.js` enforcing per-user daily token quotas.
4. Expose `/api/admin/analytics/ai-usage` and Admin cost panel.

### K. Testing Requirements
- Unit tests using `mockAdapter` covering Zod schema retry on malformed JSON, timeout handling, quota exhaustion (`429 AI_QUOTA_EXCEEDED`), and accurate `AIUsageLog` recording.

### L. Acceptance Criteria
- Switching `AI_PROVIDER` between `openai`, `gemini`, and `mock` requires zero changes to any feature service (2.1, 2.4, 4.1–4.6).
- Every AI request is logged with token count, latency, and estimated cost; exceeding quota returns HTTP 429 cleanly.

### M. Dependencies
- Depends on **1.6** (Production Deployment & Zod env validation). Prerequisite for **4.1–4.6** and shared by **2.1/2.4**.

### N. Resume Value
Demonstrates production LLMOps architecture: provider abstraction, structured output validation, FinOps token/cost governance, circuit breaking, and deterministic AI testing via mock adapters.

---

# Phase 5: Backend Scalability, Real-Time Features and Performance

**Phase Objective:** Elevate SkillBridge's backend throughput, responsiveness, and real-time interactivity using Redis caching, BullMQ asynchronous job processing, Socket.IO real-time notifications and messaging, indexed search, MongoDB aggregation-pipeline BI analytics, and full-stack performance optimizations.

**Problems Addressed:**
- Repeated read-heavy queries (public job listings, dashboards, company profiles) hit MongoDB on every request.
- Slow I/O operations (Resend emails, PDF/DOCX resume parsing, embedding generation, CSV report exports) block or risk failure during HTTP request lifecycles.
- Notifications rely on 30-second HTTP polling (`NotificationDropdown.jsx`), and no real-time student–recruiter messaging exists.
- Analytics (`analyticsStore.js`) lack MongoDB aggregation pipelines, date-range filtering, time-to-hire metrics, and CSV export.

**Phase Expected Outcome:** Sub-50ms cached reads, resilient asynchronous background queues, instant WebSocket notifications and chat, fast full-text + faceted search, and database-driven BI dashboards.

---

## 5.1 Redis Integration

### A. Objective
Introduce Redis as a distributed cache-aside layer, fast token revocation store, and shared state backbone for rate limiting, Socket.IO, and BullMQ.

### B. Current Implementation
- No Redis integration exists. `tokenBlacklist.js` and `express-rate-limit` use process-local memory; `GET /api/jobs` and dashboard endpoints query storage directly on every call.

### C. Existing Limitations
- Repeated identical reads of active job listings, company profiles, and dashboard summaries add unnecessary MongoDB Atlas IOPS and latency.
- In-memory rate limits and token blacklists do not share state across multiple Render instances or survive restarts.

### D. Proposed Implementation
1. **Why Redis Is Required:** Sub-millisecond key-value caching for hot reads, atomic TTL expiration for revoked JWTs and rate-limit counters, and required broker for BullMQ (5.2) and Socket.IO horizontal scaling (5.3).
2. **Endpoints & Cache-Aside Strategy:**
   - `GET /api/jobs` (query-hash key `jobs:list:<hash>`): **TTL 60s**; invalidated on `createJob`, `updateJob`, `publishJob`, `closeJob`, `deleteJob`, `approveJob`, `removeJob`.
   - `GET /api/jobs/:id` (`jobs:detail:<jobId>`): **TTL 180s**; invalidated on job update/close/delete.
   - `GET /api/recruiter/profile` / public company profile (`company:profile:<recruiterId>`): **TTL 300s**; invalidated on `updateRecruiterProfile`.
   - `GET /api/student/dashboard/stats`, `GET /api/recruiter/dashboard/stats`, `GET /api/admin/dashboard` (`dash:<role>:<userId>`): **TTL 45s**; invalidated on application submit, stage change, save/unsave job, or user/job moderation.
   - `GET /api/skills/search` & alias map (`taxonomy:aliases`): **TTL 1800s**; invalidated on Admin skill CRUD.
   - `tokenBlacklist` (`revoked:jti:<jti>`): **TTL = remaining JWT lifetime**.
3. **Graceful Degradation:** If `REDIS_URL` is absent in local dev or Redis temporarily disconnects, `cacheService.js` fails open cleanly (logs warning and falls through to MongoDB) so the app never crashes.

### E. Frontend Changes
- None (transparent latency reduction; optional `X-Cache: HIT|MISS` header inspection in dev).

### F. Backend Changes
- **`NEW`** `server/src/config/redis.js`: `ioredis` client factory with TLS support (Upstash/Render Redis), reconnect strategy, and health ping.
- **`NEW`** `server/src/services/cacheService.js`: `getOrSet(key, ttlSec, fetcher)`, `invalidate(key)`, `invalidateByPrefix(pattern)` using `SCAN` (never blocking `KEYS *`).
- **`MODIFIED`** `server/src/services/tokenBlacklist.js`: Use Redis `SETEX` / `EXISTS` with MongoDB `RevokedToken` fallback.
- **`MODIFIED`** `server/src/app.js`: Attach `rate-limit-redis` store when Redis is connected; include Redis status in `/api/health/ready`.
- **`MODIFIED`** `server/src/controllers/job.controller.js`, `recruiter.controller.js`, `student.controller.js`, `admin.controller.js`: Wrap hot reads with `cacheService.getOrSet()` and trigger targeted invalidations on writes.

### G. Database Changes
- No MongoDB schema changes (Redis stores ephemeral cached JSON and TTL revocation keys).

### H. APIs
- No new endpoints; `GET /api/health/ready` adds `redis: 'connected' | 'degraded'`.

### I. Technology and Dependencies
- `ioredis` (robust Node Redis client with TLS & reconnect), `rate-limit-redis` (distributed `express-rate-limit` store), Render Key Value / Upstash Redis.

### J. Implementation Steps
1. Configure `server/src/config/redis.js` and add `REDIS_URL` to `server/src/config/env.js`.
2. Build `cacheService.js` with non-blocking `SCAN` prefix invalidation and fail-open error handling.
3. Integrate cache-aside reads + write invalidation on Jobs, Dashboards, Company Profiles, and Skill Taxonomy.
4. Migrate `tokenBlacklist` and `express-rate-limit` to Redis when connected.

### K. Testing Requirements
- Integration tests verifying cache `MISS` -> `HIT` transition, immediate invalidation after `POST/PUT/DELETE /api/recruiter/jobs`, and fail-open behavior when Redis is offline.

### L. Acceptance Criteria
- Cached `GET /api/jobs` and dashboard stats achieve > 70% cache hit ratio and < 30ms p95 response time.
- Mutating a job or application immediately invalidates stale cache entries.

### M. Dependencies
- Depends on **1.3** (MongoDB optimization). Prerequisite for **5.2** and **5.3**.

### N. Resume Value
Demonstrates distributed cache-aside architecture, non-blocking `SCAN` invalidation, distributed rate limiting, and fail-open resilience patterns.

---

## 5.2 Background Job Processing

### A. Objective
Offload latency-sensitive and failure-prone workloads (transactional emails, PDF/DOCX resume parsing, vector embedding generation, scheduled interview reminders, and CSV report exports) into durable, retryable BullMQ queues backed by Redis.

### B. Current Implementation
- `emailService.js` invokes Resend `fetch()` inline inside HTTP handlers (`auth.controller.js`, `recruiter.controller.js`) with no retry queue.
- Phase 2.1/2.4 parsing and embedding generation would otherwise block HTTP responses.

### C. Existing Limitations
- Transient Resend, Cloudinary, or LLM API failures silently drop emails or stall user requests.
- `node-cron` inside a web process risks duplicate execution if multiple server instances run concurrently.

### D. Proposed Implementation
1. **Dedicated BullMQ Queues (`server/src/queues/`):**
   - `email-queue`: Registration, verification, password reset, status change, and interview emails (attempts: 5, exponential backoff starting at 2s, deterministic `jobId` for idempotency).
   - `ai-processing-queue`: Resume PDF/DOCX parsing (2.1), embedding generation/refresh (2.4), and batch candidate ranking (4.5) with concurrency cap.
   - `scheduler-queue`: Repeatable BullMQ jobs for 24h/1h interview reminders, assessment deadlines, and expired job auto-closure (replaces `node-cron` from 3.6).
   - `report-queue`: Large CSV analytics exports (5.6) stored briefly and notified upon completion.
2. **Failed-Job Management & Dead-Letter Visibility:** Retain failed jobs (`removeOnFail: 200`), log failure reasons to `AuditLog`/observability, and expose an Admin Queue Health endpoint to inspect and retry failed jobs.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/admin/AdminReports.jsx`: Add "Background Queues Status" widget showing active, waiting, completed, and failed job counts with a "Retry Failed" admin button.

### F. Backend Changes
- **`NEW`** `server/src/queues/index.js`: Queue registry and connection config sharing Redis (5.1).
- **`NEW`** `server/src/workers/email.worker.js`, `aiProcessing.worker.js`, `scheduler.worker.js`, `report.worker.js`.
- **`MODIFIED`** `server/src/events/recruitmentEvents.js`: Enqueue BullMQ jobs instead of executing inline I/O.
- **`MODIFIED`** `server/src/routes/admin.routes.js`: Add `GET /api/admin/queues/stats` and `POST /api/admin/queues/:name/retry-failed`.

### G. Database Changes
- None (BullMQ stores job state in Redis; final outcomes update `EmailLog`, `ResumeParseJob`, `Interview`, etc.).

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/admin/queues/stats` | `NEW` | View BullMQ queue depth & failed job counts | Admin |
| `POST` | `/api/admin/queues/:name/retry-failed` | `NEW` | Re-enqueue failed jobs in a specific queue | Admin |

### I. Technology and Dependencies
- `bullmq` (Redis-backed distributed job queue with retries, backoff, rate limits, and repeatable jobs).

### J. Implementation Steps
1. Set up `server/src/queues/index.js` and worker bootstrapper (can run in-process on free Render tier or as a dedicated Render Background Worker service via `WORKER_MODE=true`).
2. Implement `email.worker.js` with idempotency keys (`jobId`) and migrate `emailService` dispatches.
3. Implement `aiProcessing.worker.js`, `scheduler.worker.js`, and `report.worker.js`.
4. Add Admin queue telemetry & retry endpoints.

### K. Testing Requirements
- Integration tests verifying failed email delivery retries with exponential backoff, duplicate `jobId` enqueues are deduplicated, and dead-letter jobs appear in `/api/admin/queues/stats`.

### L. Acceptance Criteria
- HTTP endpoints enqueue work and return in < 100ms without waiting on external Resend or LLM calls.
- Transient provider failures recover automatically via retries with zero duplicate emails.

### M. Dependencies
- Depends on **5.1** (Redis Integration). Accelerates **2.1**, **2.4**, and **3.6**.

### N. Resume Value
Demonstrates asynchronous message-queue architecture (BullMQ), idempotent job design, exponential backoff, dead-letter queue handling, and horizontal worker scalability.

---

## 5.3 Real-Time Notification System

### A. Objective
Upgrade SkillBridge's 30-second HTTP polling notification dropdown (`src/components/notifications/NotificationDropdown.jsx`) to authenticated WebSocket delivery via Socket.IO with user-specific rooms, instant read-status synchronization across tabs, and automatic reconnection recovery.

### B. Current Implementation
- `src/components/notifications/NotificationDropdown.jsx` calls `setInterval(loadNotifications, 30000)` against `GET /api/notifications`.
- `server/src/routes/notification.routes.js` supports `GET /`, `PATCH /read-all`, `PATCH /:id/read`.

### C. Existing Limitations
- Up to 30-second delay for interview invites, shortlist alerts, and recruiter application alerts.
- Generates unnecessary background HTTP requests from idle tabs.

### D. Proposed Implementation
1. **Authenticated Socket.IO Server:** Attach Socket.IO to the Express HTTP server in `server/server.js`; verify JWT (from handshake `auth.token` or HTTP-only cookie) and reject revoked/suspended accounts in `io.use()` middleware.
2. **User & Job Rooms:** Join each authenticated socket to `user:<userId>` (for personal notifications and multi-tab read sync) and recruiters viewing a Kanban board to `job-board:<jobId>` (after verifying job ownership).
3. **Redis Adapter:** Configure `@socket.io/redis-adapter` when Redis is enabled so events broadcast seamlessly across multiple server instances.
4. **Resilient Frontend Client:** Create a singleton `SocketProvider` (`src/context/SocketContext.jsx`) handling connect/disconnect, exponential reconnection, and missed-notification catch-up sync upon reconnect.

### E. Frontend Changes
- **`NEW`** `src/context/SocketContext.jsx` & `src/hooks/useSocket.js`: Manages authenticated Socket.IO lifecycle, connection status, and event subscriptions.
- **`MODIFIED`** `src/components/notifications/NotificationDropdown.jsx`: Remove 30s `setInterval` polling; listen to `notification:new` and `notification:read` events with instant toast and badge count updates across tabs.
- **`MODIFIED`** `src/components/recruiter/KanbanBoard.jsx`: Listen to `board:candidate-moved` events for live collaborative updates.

### F. Backend Changes
- **`NEW`** `server/src/config/socket.js`: Socket.IO server initialization, JWT handshake auth, Redis adapter, and `emitToUser(userId, event, payload)` helper.
- **`MODIFIED`** `server/server.js`: Create explicit `http.createServer(app)` and attach Socket.IO before listening.
- **`MODIFIED`** `server/src/db/notificationStore.js` & `notification.controller.js`: Emit `notification:new` on creation and `notification:read` / `notification:read-all` on read mutations.

### G. Database Changes
- None (persists via existing `Notification` model).

### H. APIs
- WebSocket namespace `/` with events: `notification:new`, `notification:read`, `notification:read-all`, `board:join`, `board:candidate-moved`.
- Existing REST `/api/notifications/*` endpoints retained for initial hydration and reconnect catch-up.

### I. Technology and Dependencies
- `socket.io` (backend), `@socket.io/redis-adapter` (horizontal scaling), `socket.io-client` (frontend).

### J. Implementation Steps
1. Configure `server/src/config/socket.js` with JWT handshake authentication and user room binding.
2. Attach Socket.IO to `http.createServer(app)` in `server/server.js`.
3. Emit real-time events from `notificationStore` and `notification.controller.js`.
4. Build `SocketContext.jsx` and refactor `NotificationDropdown.jsx` to consume real-time events with reconnect sync.

### K. Testing Requirements
- Integration tests verifying unauthenticated or revoked-token WebSocket handshakes are rejected.
- Test verifying `notification:new` reaches only `user:<targetId>` (never leaked to other users) and marking read in Tab A updates Tab B immediately.

### L. Acceptance Criteria
- Notifications appear in < 500ms without polling.
- Disconnecting and reconnecting automatically fetches any missed notifications without duplicates.

### M. Dependencies
- Depends on **1.2** (Auth/Revocation) and **5.1** (Redis Adapter).

### N. Resume Value
Demonstrates authenticated WebSocket architecture, room-based pub/sub isolation, Redis horizontal socket scaling, and multi-tab state synchronization.

---

## 5.4 Messaging System

### A. Objective
Enable direct, persistent, real-time messaging between recruiters and students scoped strictly to active job applications, complete with conversation lists, read receipts, unread badges, and abuse/access controls.

### B. Current Implementation
- No messaging models, routes, or UI exist; recruiters can only add private internal `notes` on applications.

### C. Existing Limitations
- Recruiters and students must move off-platform to clarify interview availability, portfolio links, or offer questions, fragmenting communication history.

### D. Proposed Implementation
1. **Application-Scoped Access Control:** A `Conversation` can only be initiated between a recruiter and a student who share an existing `Application` (prevents unsolicited spam/harassment).
2. **Real-Time & Persistent Delivery:** Messages are persisted in MongoDB (`Message` collection), increment recipient's `unreadCount` on `Conversation`, and emit via Socket.IO (`message:new`, `message:read`, `typing:start`, `typing:stop`) to `user:<recipientId>`.
3. **Offline Fallback:** If recipient is offline, trigger an in-app notification (and optional rate-limited email digest).

### E. Frontend Changes
- **`NEW`** `src/pages/shared/MessagesPage.jsx` (mounted at `/student/messages` and `/recruiter/messages`): Split-pane inbox with conversation list, unread count badges, real-time message thread, read receipts (double-check icon), typing indicator, and application context header.
- **`MODIFIED`** `src/pages/recruiter/RecruiterCandidates.jsx` & `src/pages/student/StudentApplications.jsx`: Add "Message Candidate" / "Message Recruiter" button.
- **`MODIFIED`** `src/components/navigation/Sidebar.jsx`: Add Messages link with live unread badge.

### F. Backend Changes
- **`NEW`** `server/src/controllers/message.controller.js` & `server/src/routes/message.routes.js` (mounted at `/api/messages`).
- **`MODIFIED`** `server/src/config/socket.js`: Add typing indicators and read-receipt socket handlers.

### G. Database Changes
- **`NEW`** `server/src/models/Conversation.js`: `{ id, applicationId (unique), jobId, studentId, recruiterId, lastMessagePreview, lastMessageAt, unreadByStudent, unreadByRecruiter, status: 'active'|'archived' }` with indexes `{ studentId: 1, lastMessageAt: -1 }` and `{ recruiterId: 1, lastMessageAt: -1 }`.
- **`NEW`** `server/src/models/Message.js`: `{ id, conversationId, senderId, senderRole, body (max 2000 chars), attachments[], readAt, createdAt }` with compound index `{ conversationId: 1, createdAt: -1 }`.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/messages/conversations` | `NEW` | List user's conversations with unread counts | Student / Recruiter |
| `POST` | `/api/messages/conversations` | `NEW` | Get or create conversation for an `applicationId` | Recruiter / Student (participant) |
| `GET` | `/api/messages/conversations/:id` | `NEW` | Paginated message history (cursor-based) | Participant only |
| `POST` | `/api/messages/conversations/:id` | `NEW` | Send message (persists + emits Socket.IO) | Participant only |
| `PATCH` | `/api/messages/conversations/:id/read` | `NEW` | Mark conversation messages as read & emit receipt | Participant only |

### I. Technology and Dependencies
- Existing Mongoose + Socket.IO (5.3) + Zod sanitization.

### J. Implementation Steps
1. Create `Conversation.js` and `Message.js` models.
2. Implement `message.controller.js` with strict participant & application-link authorization.
3. Wire Socket.IO real-time delivery, typing events, and read receipts.
4. Build `MessagesPage.jsx` and add sidebar navigation badge.

### K. Testing Requirements
- Security/IDOR tests verifying a third-party student or recruiter receives HTTP 403 when reading or posting to another user's conversation.
- Integration tests verifying unread counters increment and reset accurately on `/read`.

### L. Acceptance Criteria
- Students and recruiters exchange real-time messages tied to applications with persistent cursor-paginated history, read receipts, and unread badges.

### M. Dependencies
- Depends on **5.3** (Real-Time Notification System / Socket.IO).

### N. Resume Value
Demonstrates real-time bidirectional chat architecture, cursor-based pagination, anti-spam domain access rules, and read-receipt synchronization.

---

## 5.5 Advanced Search and Filtering

### A. Objective
Replace in-memory JS filtering with database-native full-text and multi-faceted search for both Jobs (students) and Candidates (recruiters), supporting relevance scoring, multi-skill filtering, salary/experience ranges, location, sorting, and fast pagination.

### B. Current Implementation
- `server/src/db/jobStore.js` loads jobs and filters via JavaScript `.filter()` / `.includes()`.
- `RecruiterCandidates.jsx` filters loaded candidates primarily in-memory or with basic string matching.

### C. Existing Limitations
- Linear `O(N)` full-collection scans degrade rapidly as jobs and candidate profiles scale to thousands of records.
- No relevance ranking, fuzzy typo tolerance, or faceted filter counts computed at the database layer.

### D. Proposed Implementation
1. **MongoDB Text / Atlas Search Indexes:** Create weighted search index on `Job` (`title: 10`, `skills: 8`, `company: 5`, `description: 2`) and `StudentProfile` (`normalizedSkills.canonicalName: 10`, `headline: 6`, `college: 4`, `about: 2`).
2. **Faceted Aggregation Endpoint (`$facet`):** Return paginated results AND live facet counts (by job type, arrangement, experience level, top locations) in a single MongoDB aggregation round trip.
3. **Recruiter Candidate Search:** Allow recruiters to filter their applicant pool (and opted-in `openToWork: true` talent) by skills, min match score, graduation year, stage, and location.

### E. Frontend Changes
- **`MODIFIED`** `src/pages/student/StudentJobs.jsx`: Bind search bar (already using `useDebounce.js`), multi-skill chips, salary range slider, arrangement/type facets, and URL query-param persistence (shareable search links).
- **`MODIFIED`** `src/pages/recruiter/RecruiterCandidates.jsx`: Add multi-skill, stage, and match-score range filters synced to URL query params.

### F. Backend Changes
- **`NEW`** `server/src/services/searchService.js`: Builds safe, parameterized MongoDB aggregation pipelines (`$search` on Atlas with `$text` / regex fallback for local MongoDB) and `$facet` counts.
- **`MODIFIED`** `server/src/controllers/job.controller.js` & `recruiter.controller.js`: Delegate search queries to `searchService.js`.

### G. Database Changes
- **`MODIFIED`** `Job.js` & `StudentProfile.js`: Add weighted MongoDB text indexes and Atlas Search index definitions (`server/src/db/atlasSearchIndexes.json`).

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/jobs` | `MODIFIED` | Full-text + multi-skill + salary/location/type faceted search with pagination | Optional |
| `GET` | `/api/recruiter/candidates` | `MODIFIED` | Indexed candidate search across skills, stage, score, and keyword | Recruiter |

### I. Technology and Dependencies
- MongoDB Atlas Search / MongoDB `$facet` aggregation pipelines + Redis caching (5.1) for popular queries.

### J. Implementation Steps
1. Define weighted text indexes and Atlas Search index JSON configs.
2. Implement `searchService.js` with `$facet` pipeline returning `{ items, facets, pagination }`.
3. Update `GET /api/jobs` and `GET /api/recruiter/candidates` controllers.
4. Sync frontend filters with `useSearchParams` so searches are bookmarkable and survive refresh.

### K. Testing Requirements
- Integration tests verifying multi-skill AND/OR filters, salary range boundaries, pagination totals, and NoSQL injection resistance on regex/query params.

### L. Acceptance Criteria
- Multi-faceted job and candidate searches execute via database indexes in < 120ms (p95) with accurate facet counts and URL-synced filters.

### M. Dependencies
- Depends on **1.3** (Database Optimization) and **2.3** (Skill Taxonomy).

### N. Resume Value
Demonstrates MongoDB `$facet` faceted search, weighted relevance indexing, NoSQL injection hardening, and URL-driven frontend filter state.

---

## 5.6 Advanced Analytics and Business Intelligence

### A. Objective
Replace `server/src/db/analyticsStore.js`'s JSON-file calculations with real-time MongoDB aggregation pipelines delivering hiring funnel conversions, time-to-hire, recruiter performance, student engagement, date-range filtering, and downloadable CSV reports.

### B. Current Implementation
- `server/src/db/analyticsStore.js` reads `server/data/studentData.json` and computes static counts in JavaScript without date-range parameters, time-to-hire, or CSV export.
- `StudentAnalytics.jsx`, `RecruiterAnalytics.jsx`, and `AdminReports.jsx` render Recharts visualizations.

### C. Existing Limitations
- Cannot answer time-series questions ("Last 7d / 30d / 90d / Custom Range"), calculate median time-to-hire or stage-to-stage drop-off rates, or export reports for leadership review.

### D. Proposed Implementation
1. **MongoDB Aggregation Pipelines (`analyticsService.js`):**
   - **Recruiter BI:** Stage-by-stage hiring funnel (`Applied -> Screening -> Shortlisted -> Assessment -> Interview -> Offer -> Hired`), conversion % at each step, average & median **Time-to-Hire** (`hiredAt - appliedAt`), **Time-to-Shortlist**, and per-job performance table.
   - **Student BI:** Application velocity over time, response/shortlist/interview conversion rates, top-performing skill categories, and average match score of shortlisted vs. rejected applications.
   - **Admin BI:** Platform growth (DAU/WAU/MAU signups), job approval turnaround time, recruiter fill rate, and recommendation CTR (from 2.7).
2. **Date-Range Filters & CSV Export:** Every analytics endpoint accepts `startDate`, `endDate`, and optional `jobId`. Add streaming CSV export endpoint (with formula-injection sanitization: prefix `=`, `+`, `-`, `@` cells).

### E. Frontend Changes
- **`MODIFIED`** `src/pages/recruiter/RecruiterAnalytics.jsx`, `StudentAnalytics.jsx`, `AdminReports.jsx`: Add Date Range Selector (`7d`, `30d`, `90d`, `All Time`, Custom), funnel drop-off visualization, Time-to-Hire KPI cards, and "Export CSV" button.

### F. Backend Changes
- **`NEW`** `server/src/services/analyticsService.js`: MongoDB `$match` / `$group` / `$bucket` / `$facet` pipelines cached in Redis (TTL 60s).
- **`NEW`** `server/src/utils/csvExporter.js`: RFC 4180 CSV serializer with CSV formula-injection protection.
- **`MODIFIED`** `server/src/controllers/analytics.controller.js` & routes: Accept date filters and add CSV export routes.

### G. Database Changes
- Uses existing `Application`, `Job`, `User`, `Interview`, `AuditLog` with compound date indexes (`{ recruiterId: 1, appliedAt: -1 }`, `{ status: 1, hiredAt: -1 }`).

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/recruiter/analytics?from=&to=&jobId=` | `MODIFIED` | Funnel conversion, time-to-hire & recruiter KPIs | Recruiter |
| `GET` | `/api/student/analytics?from=&to=` | `MODIFIED` | Student engagement & conversion metrics | Student |
| `GET` | `/api/admin/analytics?from=&to=` | `MODIFIED` | Platform-wide BI metrics | Admin |
| `GET` | `/api/recruiter/analytics/export.csv` | `NEW` | Download filtered recruitment report as CSV | Recruiter |
| `GET` | `/api/admin/analytics/export.csv` | `NEW` | Download platform audit/BI report as CSV | Admin |

### I. Technology and Dependencies
- MongoDB Aggregation Framework + existing Recharts 3.10.1 + Redis cache (5.1).

### J. Implementation Steps
1. Build MongoDB aggregation pipelines in `analyticsService.js` for Student, Recruiter, and Admin BI.
2. Build `csvExporter.js` with CSV injection neutralization.
3. Update `analytics.controller.js` to accept `from`/`to` query params and serve CSV exports.
4. Upgrade frontend analytics pages with date range pickers, funnel charts, and export buttons.

### K. Testing Requirements
- Integration tests with seeded timestamped applications verifying exact funnel conversion percentages and Time-to-Hire math.
- Security test verifying CSV export neutralizes `=CMD|...` formula payloads.

### L. Acceptance Criteria
- All three analytics dashboards compute metrics 100% via MongoDB aggregation pipelines with date-range filtering and working CSV downloads.

### M. Dependencies
- Depends on **1.3** (Database Optimization), **3.1** (8-stage pipeline), and **5.1** (Redis).

### N. Resume Value
Demonstrates complex MongoDB aggregation pipelines (`$facet`, `$group`, date-diff math), BI funnel modeling, and CSV injection security.

---

## 5.7 Performance Optimization

### A. Objective
Build upon SkillBridge's existing Vite code splitting and React lazy loading to optimize end-to-end latency across API payloads, database queries, image delivery, static asset caching, and large list rendering.

### B. Current Implementation
- **Already Implemented:** `src/routes/AppRoutes.jsx` uses `React.lazy()` + `Suspense` for all 20+ pages; `vite.config.js` splits vendor chunks (`vendor-charts`, `vendor-icons`, `vendor-router`, `vendor-react`, `vendor-axios`) with all chunks < 500 kB.
- **Not Yet Implemented:** Express lacks gzip/Brotli response compression (`compression`), `express.static(CLIENT_DIST_PATH)` lacks immutable cache headers for hashed `/assets/*`, images lack responsive Cloudinary transforms (`f_auto,q_auto`), and large recruiter candidate lists render without virtualization.

### C. Existing Limitations
- Uncompressed JSON responses and non-cached hashed JS/CSS assets increase TTFB and bandwidth on Render.
- Rendering 200+ candidate cards on a Kanban board or list view causes React DOM lag.

### D. Proposed Implementation
1. **HTTP Compression & Cache Headers:** Add `compression` middleware in `server/src/app.js`; serve `/assets/*` with `Cache-Control: public, max-age=31536000, immutable` while keeping `index.html` at `Cache-Control: no-cache`.
2. **Payload & Query Slimming:** Enforce `ETag` conditional requests, field projections, and strict pagination defaults across all list endpoints.
3. **Frontend Optimization:** Add Cloudinary `f_auto,q_auto,w_200` transforms for avatars/logos, `loading="lazy"` on below-the-fold images, route chunk prefetch on sidebar link hover, and virtualized scrolling (`@tanstack/react-virtual`) for large candidate/job lists.

### E. Frontend Changes
- **`MODIFIED`** `src/components/navigation/SidebarItem.jsx`: Prefetch lazy route chunks on `onMouseEnter`/`onFocus`.
- **`MODIFIED`** `src/pages/recruiter/RecruiterCandidates.jsx` & `StudentJobs.jsx`: Virtualize long lists when item count > 50 and apply responsive image transforms.

### F. Backend Changes
- **`MODIFIED`** `server/src/app.js`: Add `compression()` middleware and split `express.static` cache headers (`immutable` for hashed `/assets`, `no-cache` for `index.html`).

### G. Database Changes
- None (relies on Phase 1.3 indexes and Phase 5.1 Redis cache).

### H. APIs
- All `/api/*` responses benefit from gzip/Brotli compression and `ETag` `304 Not Modified` support.

### I. Technology and Dependencies
- `compression` (Express gzip/deflate middleware), `@tanstack/react-virtual` (lightweight React 19 list virtualization).

### J. Implementation Steps
1. Add `compression` and split static `Cache-Control` headers in `server/src/app.js`.
2. Add Cloudinary auto-format/auto-quality URL helper in `src/utils/formatters.js`.
3. Add hover route prefetching and list virtualization for large tables/boards.
4. Run Lighthouse audit and record before/after Core Web Vitals (LCP, INP, CLS, transfer size).

### K. Testing Requirements
- Integration test verifying `/assets/*.js` returns `Cache-Control: public, max-age=31536000, immutable` and `index.html` returns `no-cache`.
- Verify `Accept-Encoding: gzip` returns compressed JSON on `/api/jobs`.

### L. Acceptance Criteria
- Lighthouse Performance score >= 90 on Landing, Jobs, and Dashboard pages.
- API payload transfer size reduced by >= 60% via compression; hashed assets cached immutably.

### M. Dependencies
- Depends on **5.1** (Redis Integration).

### N. Resume Value
Demonstrates full-stack web performance engineering (HTTP caching headers, Brotli/gzip compression, list virtualization, Core Web Vitals optimization).

---

# Phase 6: Final Polish, Observability and Professional Presentation

**Phase Objective:** Elevate SkillBridge to enterprise-level reliability, polish, and portfolio readiness with WCAG accessibility, React error boundaries, structured logging and Sentry APM, Playwright E2E and k6 load testing, staging CI/CD gates, architecture documentation, live demo accounts, and quantified resume metrics.

**Problems Addressed:**
- Uncaught React runtime errors can blank the UI without a recovery boundary.
- Production debugging relies on unstructured `console.log` without request correlation IDs, API latency histograms, or external error monitoring.
- No browser E2E suite or HTTP load-testing benchmarks exist to prove real-world scalability.

**Phase Expected Outcome:** A resilient, observable, WCAG-compliant, load-tested, publicly deployed SkillBridge showcase backed by concrete engineering benchmarks and polished technical documentation.

---

## 6.1 UI/UX Improvements

### A. Objective
Polish SkillBridge's visual consistency, WCAG 2.1 AA accessibility, resilient error handling, optimistic interactions, and form UX across all Student, Recruiter, Admin, and Public views.

### B. Current Implementation
- `src/components/ui/` already provides `Alert`, `Badge`, `Button`, `Card`, `EmptyState`, `ErrorMessage`, `Input`, `Loading`/`Skeleton`, `Modal`, `PageHeader`, `Select`, `Textarea`, `ThemeToggle`, and `src/design-system/tokens.js`.
- No global React `ErrorBoundary` or centralized Toast notification provider exists (pages like `RecruiterCandidates.jsx` and `StudentProfile.jsx` duplicate local `toastMessage` state).

### C. Existing Limitations
- An uncaught rendering error in any dashboard crashes the entire React tree.
- Keyboard focus traps in modals, ARIA landmarks, and screen-reader announcements (`aria-live`) are inconsistent across pages.

### D. Proposed Implementation
1. **React Error Boundaries:** Add root `GlobalErrorBoundary` + per-workspace `WorkspaceErrorBoundary` with "Reload Section" recovery and Sentry error capture (6.2).
2. **Global Toast & Optimistic UI System:** Consolidate duplicated page-level `toastMessage` hooks into a unified `ToastContext` supporting undo actions and optimistic bookmark/read/stage updates.
3. **WCAG 2.1 AA Audit:** Enforce focus trapping in `Modal.jsx`, keyboard navigation across `Sidebar`, `Dropdown`, and `KanbanBoard`, skip-to-content link, color contrast >= 4.5:1 in both Light and Dark themes, and inline form validation with `aria-describedby`.
4. **Consistent Skeletons & Empty States:** Replace remaining spinner-only states with layout-matched skeletons (`Skeleton`) and actionable `EmptyState` cards.

### E. Frontend Changes
- **`NEW`** `src/components/ui/ErrorBoundary.jsx` & `src/context/ToastContext.jsx`.
- **`MODIFIED`** `src/App.jsx`, `src/components/ui/Modal.jsx`, `src/components/navigation/TopNav.jsx`, `src/pages/*`: Integrate ErrorBoundary, global Toast, skip link, and layout skeletons.

### F. Backend Changes
- None.

### G. Database Changes
- None.

### H. APIs
- None.

### I. Technology and Dependencies
- Existing React 19, Tailwind CSS v4, Lucide icons; optional `axe-core` / `@axe-core/playwright` for automated accessibility audits in 6.3.

### J. Implementation Steps
1. Build `ErrorBoundary.jsx` and `ToastContext.jsx` and wrap `App.jsx`.
2. Audit and harden `Modal.jsx` focus trap, ESC handling, and ARIA attributes across `src/components/ui/`.
3. Replace ad-hoc `toastMessage` state in `StudentProfile.jsx` and `RecruiterCandidates.jsx` with `useToast()`.
4. Verify mobile responsiveness (375px, 768px, 1280px) in both light and dark modes.

### K. Testing Requirements
- React Testing Library tests verifying `ErrorBoundary` catches thrown render errors and recovers on reset.
- Automated `axe-core` accessibility scan reporting 0 critical/serious WCAG violations across key routes.

### L. Acceptance Criteria
- Zero unhandled white-screen crashes on component render errors.
- Lighthouse Accessibility score >= 95 across Public, Student, Recruiter, and Admin workspaces.

### M. Dependencies
- Depends on **5.7** (Performance Optimization) and completion of Phase 2–5 UI views.

### N. Resume Value
Demonstrates design-system maturity, WCAG 2.1 AA accessibility engineering, fault-tolerant React error boundaries, and optimistic UX patterns.

---

## 6.2 Observability

### A. Objective
Replace unstructured `console.log` statements with structured JSON logging, per-request correlation IDs, API latency metrics, Sentry error/performance monitoring, and external service health tracking.

### B. Current Implementation
- `server/src/app.js`, `server.js`, and services use `console.log`/`console.warn`/`console.error`.
- No correlation IDs (`X-Request-Id`), APM tracing, or Sentry SDK are installed.

### C. Existing Limitations
- Debugging production errors across HTTP requests, BullMQ workers, MongoDB, Redis, Resend, and LLM providers is difficult without correlated structured logs and stack-trace aggregation.

### D. Proposed Implementation
1. **Structured Logging (`pino` + `pino-http`):** Emit newline-delimited JSON logs with `requestId`, `userId` (anonymized/ID only), `method`, `path`, `statusCode`, `durationMs`, and automatic redaction of `req.headers.authorization`, `req.headers.cookie`, `password`, and `token`.
2. **Correlation ID Middleware:** Read incoming `X-Request-Id` or generate `crypto.randomUUID()`, attach to `req.id`, return in response header `X-Request-Id`, and propagate into BullMQ job metadata and `AuditLog`.
3. **Sentry APM & Error Tracking:** Instrument Express (`@sentry/node`) and React (`@sentry/react` inside `ErrorBoundary.jsx`) with environment tags, release versions, and PII scrubbing.
4. **Latency & External Service Monitoring:** Track p50/p95/p99 latency and error counts for MongoDB, Redis, Resend, Cloudinary, and LLM APIs exposed to Admin health dashboard.

### E. Frontend Changes
- **`MODIFIED`** `src/main.jsx` & `src/components/ui/ErrorBoundary.jsx`: Initialize `@sentry/react` (only when `VITE_SENTRY_DSN` is configured) with release tagging and error boundary reporting.

### F. Backend Changes
- **`NEW`** `server/src/config/logger.js`: Pino logger with redaction rules (`redact: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.token']`).
- **`NEW`** `server/src/middleware/requestContext.middleware.js`: Correlation ID (`X-Request-Id`) + request latency tracker.
- **`NEW`** `server/src/config/sentry.js`: `@sentry/node` init and Express error handler wiring.
- **`MODIFIED`** `server/src/app.js`: Register `requestContext`, `pino-http`, and Sentry error handler.

### G. Database Changes
- **`MODIFIED`** `server/src/models/AuditLog.js`: Add optional `requestId: String` for end-to-end request correlation.

### H. APIs
| Method | Endpoint | Status | Purpose | Auth |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/admin/system/metrics` | `NEW` | API latency percentiles, error rate & external service health | Admin |

### I. Technology and Dependencies
- `pino`, `pino-http` (high-throughput JSON logger), `@sentry/node`, `@sentry/react` (error tracking & APM).

### J. Implementation Steps
1. Configure `logger.js` with strict PII/secret redaction and replace raw `console.*` calls in production code paths.
2. Add `requestContext.middleware.js` emitting `X-Request-Id` on every response.
3. Configure `@sentry/node` and `@sentry/react` gated by `SENTRY_DSN` / `VITE_SENTRY_DSN`.
4. Add `/api/admin/system/metrics` summarizing latency and service health.

### K. Testing Requirements
- Unit test verifying Pino redacts `Authorization`, `Cookie`, and `password` fields before output.
- Integration test verifying every API response includes an `X-Request-Id` header matching the log entry.

### L. Acceptance Criteria
- 100% of backend HTTP requests emit structured JSON logs with `requestId` and `durationMs` and zero leaked secrets.
- Unhandled 500 errors and React crashes appear in Sentry with correlated `requestId`.

### M. Dependencies
- Depends on **1.6** (Production Deployment Improvements) and **6.1** (ErrorBoundary).

### N. Resume Value
Demonstrates production observability (Three Pillars: structured logs, latency metrics, distributed request correlation) and Sentry APM integration.

---

## 6.3 Advanced Testing

### A. Objective
Validate SkillBridge end-to-end in real browsers with Playwright, benchmark API scalability under concurrent traffic with k6, and formalize automated security and regression test suites.

### B. Current Implementation
- Unit & API tests exist via Vitest + Supertest (`src/tests/*.test.jsx` and `server/tests/`), but no browser E2E tests or load tests exist.

### C. Existing Limitations
- Full browser interactions (SPA routing, cookie/refresh flow, drag-and-drop Kanban, WebSocket notifications, dark mode persistence, file uploads) are not tested end-to-end.
- No empirical throughput (RPS) or p95 latency numbers exist under concurrent load.

### D. Proposed Implementation
1. **Playwright E2E Suite (`e2e/`):**
   - `student-journey.spec.ts`: Register -> upload & parse resume -> browse jobs -> view semantic match -> apply -> track status -> receive real-time notification.
   - `recruiter-journey.spec.ts`: Login -> AI analyze JD -> publish job -> drag candidate across Kanban -> schedule interview -> send message.
   - `admin-journey.spec.ts`: Login -> approve job -> suspend/activate user -> inspect audit logs & AI usage.
   - `accessibility.spec.ts`: `@axe-core/playwright` scan on core pages.
2. **k6 Load Testing (`load-tests/`):**
   - `jobs-search-load.js`: Ramp 10 -> 100 concurrent virtual users querying `GET /api/jobs` (measuring cache hit latency vs. cold DB latency).
   - `auth-and-apply-load.js`: Mixed read/write traffic validating p95 < 250ms and error rate < 0.5%.
3. **Security Regression Suite:** Automated OWASP checks (NoSQL injection payloads, JWT algorithm confusion `alg: none`, IDOR matrix across all 3 roles, rate-limit enforcement).

### E. Frontend Changes
- **`MODIFIED`** Key interactive elements: Add stable `data-testid` attributes only where semantic ARIA roles are insufficient for Playwright selectors.

### F. Backend Changes
- **`NEW`** `e2e/*.spec.js` & `playwright.config.js` (at repository root).
- **`NEW`** `load-tests/jobs-search-load.js`, `load-tests/mixed-workload.js`.

### G. Database Changes
- None (E2E runs against an isolated test MongoDB database seeded via test fixtures).

### H. APIs
- None.

### I. Technology and Dependencies
- `@playwright/test`, `@axe-core/playwright` (browser E2E & a11y), `k6` (load testing CLI).

### J. Implementation Steps
1. Configure `playwright.config.js` launching the built single-service server automatically (`webServer`).
2. Author Student, Recruiter, Admin, and Accessibility E2E specs.
3. Author k6 load scripts and execute against a staging/local production build to capture p50/p95/p99 and RPS benchmarks.
4. Save benchmark outputs in `docs/benchmarks.md` for resume verification.

### K. Testing Requirements
- All Playwright E2E specs pass headlessly in Chromium and Firefox in CI.
- k6 thresholds (`http_req_duration: ['p(95)<250']`, `http_req_failed: ['rate<0.01']`) pass cleanly.

### L. Acceptance Criteria
- Full browser E2E suite runs cleanly on pull requests with screenshot/trace artifacts on failure.
- Reproducible k6 load-test report documents RPS, p95 latency, and Redis cache speedup.

### M. Dependencies
- Depends on **6.1** (UI/UX) and **5.7** (Performance Optimization).

### N. Resume Value
Demonstrates full-pyramid QA engineering (unit, integration, Playwright E2E, k6 performance load testing, and automated WCAG scanning).

---

## 6.4 CI/CD Improvements

### A. Objective
Upgrade `.github/workflows/ci.yml` into a multi-stage continuous delivery pipeline with automated linting, unit/integration/E2E tests, dependency & secret scanning, staging deployment with smoke tests, and controlled production promotion.

### B. Current Implementation
- `.github/workflows/ci.yml` runs `frontend-ci` (ESLint, Vitest, build), `backend-ci` (Node test scripts + Vitest), and `deployment-readiness` (checks `dist/index.html`) on push/PR.

### C. Existing Limitations
- No automated secret scanning (`gitleaks`), dependency vulnerability scanning (`npm audit` / CodeQL), Playwright E2E gate, or staging -> production promotion workflow.

### D. Proposed Implementation
1. **Quality & Security Gates (on every PR):**
   - Lint (`eslint .`) + Frontend Vitest with coverage.
   - Backend Vitest against `MongoMemoryReplSet` with coverage + OpenAPI spec validation.
   - Security job: `gitleaks` secret scan + `npm audit --audit-level=high` (root and `server/`).
   - E2E job: Build single-service bundle and execute Playwright E2E tests.
2. **Staging -> Production Release Pipeline:**
   - Merge to `develop` (or `staging`) auto-deploys to a Render Staging service -> runs `scripts/smoke-test.mjs` against staging URL.
   - Merge to `main` (with passing CI + optional manual GitHub Environment approval) triggers Render Production deploy webhook + automated production smoke test + Sentry release marker.

### E. Frontend Changes
- None.

### F. Backend Changes
- **`MODIFIED`** `.github/workflows/ci.yml`: Add security scan job, E2E job, coverage artifacts, and staging/production smoke test jobs.
- **`NEW`** `.github/workflows/release.yml`: Controlled production deployment + Sentry release tagging + smoke verification.

### G. Database Changes
- Run `npm --prefix server run db:indexes` safely as part of release pre-flight.

### H. APIs
- Uses `/api/health` and `/api/health/ready` in smoke tests.

### I. Technology and Dependencies
- GitHub Actions, `gitleaks/gitleaks-action`, Render Deploy Hooks, Sentry CLI (optional).

### J. Implementation Steps
1. Add security scanning (`gitleaks` + `npm audit`) and Playwright E2E job to `.github/workflows/ci.yml`.
2. Create `release.yml` with GitHub Environment protection rules (`staging`, `production`).
3. Configure post-deploy `scripts/smoke-test.mjs` verification step.

### K. Testing Requirements
- Open a test PR verifying all CI jobs execute, fail fast on lint/test/audit violation, and pass cleanly when fixed.

### L. Acceptance Criteria
- Zero unverified commits can reach production without passing lint, unit/integration, E2E, security audit, and staging smoke tests.

### M. Dependencies
- Depends on **6.2** (Observability) and **6.3** (Playwright E2E).

### N. Resume Value
Demonstrates DevSecOps CI/CD engineering (automated secret scanning, E2E gates, staging smoke tests, and controlled production release pipelines).

---

## 6.5 Documentation

### A. Objective
Deliver comprehensive, portfolio-grade technical documentation covering architecture, database design, API contracts, environment setup, deployment operations, and contributor guidelines.

### B. Current Implementation
- `README.md` covers single-service Render deployment, basic folder structure, and local commands.
- No architecture diagrams, ER diagrams, `CONTRIBUTING.md`, `SECURITY.md`, or `docs/` technical deep dives exist.

### C. Existing Limitations
- Technical recruiters and engineers reviewing the GitHub repository cannot quickly grasp the system's depth (AI pipelines, Redis/BullMQ, Socket.IO, ATS state machine, evaluation metrics).

### D. Proposed Implementation
1. Upgrade `README.md` with badges (CI status, license, tech stack), high-level Mermaid architecture diagram, live demo link, feature highlights, and quickstart.
2. Create `docs/` technical suite:
   - `docs/ARCHITECTURE.md`: Single-service request flow, AI LLM Gateway, Redis + BullMQ, Socket.IO topology.
   - `docs/DATABASE.md`: Full ER diagram, collection index strategy, and transaction boundaries.
   - `docs/DEPLOYMENT.md`: MongoDB Atlas, Redis, Cloudinary, Resend, AI provider, and Render setup guide.
   - `docs/BENCHMARKS.md`: k6 load test results, Lighthouse scores, and Recommendation Precision@K/NDCG@K results.
3. Add `CONTRIBUTING.md` and `SECURITY.md` at repository root.

### E. Frontend Changes
- None.

### F. Backend Changes
- **`NEW`** `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`, `docs/BENCHMARKS.md`, `CONTRIBUTING.md`, `SECURITY.md`.
- **`MODIFIED`** `README.md`: Polish with visual diagrams, screenshots, and links to `docs/` and `/api/docs`.

### G. Database Changes
- None.

### H. APIs
- Cross-link OpenAPI `/api/docs` directly from `README.md`.

### I. Technology and Dependencies
- Mermaid diagrams (natively rendered by GitHub Markdown).

### J. Implementation Steps
1. Author `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`, and `docs/BENCHMARKS.md`.
2. Author `CONTRIBUTING.md` and `SECURITY.md`.
3. Update `README.md` with clean visual hierarchy, badges, screenshots, and verified links.

### K. Testing Requirements
- Validate all relative Markdown links and Mermaid diagrams render cleanly on GitHub.

### L. Acceptance Criteria
- A new engineer can clone, configure, test, and understand the entire SkillBridge architecture in under 15 minutes using the documentation alone.

### M. Dependencies
- Depends on **6.4** (CI/CD) and **1.4** (OpenAPI docs).

### N. Resume Value
Demonstrates technical communication, system-design documentation, and open-source repository hygiene.

---

## 6.6 Project Demonstration

### A. Objective
Prepare a polished, zero-friction public demonstration environment of SkillBridge with curated read-safe demo accounts, visual walkthrough assets, and a compelling GitHub presentation.

### B. Current Implementation
- Production deployment is configured via `render.yaml`, and `seedMongo.js` safely prevents auto-creating insecure default passwords in production.
- No public demo walkthrough video, curated screenshot gallery, or controlled demo-mode banner exists.

### C. Existing Limitations
- Hiring managers and reviewers rarely create accounts from scratch unless one-click demo access or a crisp walkthrough is immediately available.

### D. Proposed Implementation
1. **Controlled Demo Accounts Strategy:**
   - Provision dedicated, isolated demo accounts (`demo.student@skillbridge.io`, `demo.recruiter@skillbridge.io`) seeded via an explicit opt-in script (`npm run seed:demo`) with realistic sample jobs, applications, Kanban stages, and notifications—**never** auto-seeded with hardcoded passwords in `server.js`.
   - Protect demo accounts from permanent deletion (`DELETE /api/auth/account`) and password tampering when `DEMO_MODE=true`, with a nightly BullMQ job resetting demo account data to a pristine state.
   - For **Admin demonstration**, use a read-only Demo Admin mode (or recorded walkthrough) so public visitors can inspect dashboards, audit logs, and AI cost analytics without suspending real users.
2. **Visual Showcase Assets:** Capture high-resolution light/dark screenshots (Student Dashboard, Semantic Match + Skill Gap, Recruiter Kanban Board, AI Career Assistant / Mock Interview, BI Analytics) and a 2–3 minute narrated demo video embedded in `README.md`.

### E. Frontend Changes
- **`NEW`** `src/components/auth/DemoAccountPicker.jsx`: Optional component rendered on `LoginPage.jsx` **only** when `VITE_ENABLE_DEMO_LOGIN=true` to prefill Student/Recruiter demo credentials in one click.

### F. Backend Changes
- **`NEW`** `server/src/scripts/seedDemoData.js`: Explicit idempotent demo dataset seeder (realistic jobs, applications, interviews, notifications).
- **`MODIFIED`** `server/src/controllers/auth.controller.js`: Guard demo accounts against deletion/password changes when `DEMO_MODE=true`.

### G. Database Changes
- **`MODIFIED`** `server/src/models/User.js`: Add optional `isDemoAccount: Boolean` (default `false`).

### H. APIs
- No new public endpoints; demo accounts authenticate through standard `POST /api/auth/login`.

### I. Technology and Dependencies
- Existing stack + screen-recording/screenshot tooling.

### J. Implementation Steps
1. Create `seedDemoData.js` and demo-account mutation guards (`isDemoAccount`).
2. Add opt-in `DemoAccountPicker.jsx` behind `VITE_ENABLE_DEMO_LOGIN`.
3. Deploy live public instance on Render, run `scripts/smoke-test.mjs`, capture light/dark screenshots and 2–3 minute demo video, and embed in `README.md`.

### K. Testing Requirements
- Security test verifying `isDemoAccount` users cannot delete their account or modify platform-wide `AdminSettings` in read-only demo mode.

### L. Acceptance Criteria
- Public Render URL loads cleanly, demo Student and Recruiter accounts showcase all major features end-to-end, and GitHub README features polished screenshots and demo video.

### M. Dependencies
- Depends on **6.5** (Documentation) and **6.4** (Production Deployment).

### N. Resume Value
Dramatically increases recruiter/interviewer engagement by making complex full-stack and AI engineering immediately verifiable in 60 seconds.

---

## 6.7 Final Resume Optimization

### A. Objective
Distill SkillBridge's completed architecture, engineering trade-offs, and empirically measured metrics into crisp resume bullets, system-design talking points, and interview preparation artifacts.

### B. Current Implementation
- No consolidated metrics log or engineering trade-off summary exists.

### C. Existing Limitations
- Without recorded before/after numbers (bundle size, p95 latency, cache hit rate, Precision@K, test count, load RPS), resume descriptions remain generic instead of quantifiable.

### D. Proposed Implementation
1. Compile a **Measured Engineering Metrics Sheet (`docs/RESUME_METRICS.md`)** containing only verified numbers captured during Phases 1–6:
   - Bundle optimization (initial 1.22 MB -> < 500 kB chunks, Lighthouse Performance/Accessibility scores).
   - API latency before vs. after Redis caching & MongoDB compound indexes (`IXSCAN`).
   - k6 peak RPS and p95 latency under concurrent load.
   - Offline recommendation evaluation (Baseline keyword matcher vs. Hybrid semantic engine Precision@5, Recall@10, NDCG@10).
   - Test coverage & E2E pass counts (Vitest + Supertest + Playwright).
   - LLM FinOps governance (cost per resume parse / mock interview, cache savings).
2. Draft 3–4 impact-driven XYZ resume bullets and a 1-page **System Design Interview Guide** covering key architectural decisions (why Single-Service Render, why hybrid embeddings + taxonomy, why BullMQ + Redis, why human-in-the-loop AI candidate ranking).

### E. Frontend Changes
- None.

### F. Backend Changes
- **`NEW`** `docs/RESUME_METRICS.md`: Verified metrics log, resume bullets, and system-design interview Q&A.

### G. Database Changes
- None.

### H. APIs
- None.

### I. Technology and Dependencies
- Metrics sourced from Vite build output, MongoDB `explain()`, Redis stats, `evaluateRecommendations.js`, Vitest coverage, Lighthouse, and k6.

### J. Implementation Steps
1. Collect verified before/after numbers from Phases 1–6 test and benchmark runs.
2. Author `docs/RESUME_METRICS.md` with quantified resume bullets and architecture deep-dive talking points.
3. Cross-check every claimed metric against reproducible scripts in the repository.

### K. Testing Requirements
- Audit every number in `docs/RESUME_METRICS.md` against actual command outputs—zero fabricated or estimated metrics.

### L. Acceptance Criteria
- Every resume bullet is backed by a reproducible benchmark or test artifact inside the repository.

### M. Dependencies
- Depends on **6.6** (Project Demonstration) and all prior phases.

### N. Resume Value
Converts months of deep full-stack, distributed-systems, and AI engineering into clear, defensible, high-signal career narratives for senior/SDE interviews.

---

## F. API Evolution Plan

| Endpoint Group | Current Endpoints (Verified) | New / Modified Endpoints | Phase |
| :--- | :--- | :--- | :---: |
| **`/api/auth`** | `POST /register`, `/login`, `/logout`, `GET /me`, `DELETE /account` | `NEW`: `POST /refresh`, `/forgot-password`, `/reset-password`, `/verify-email`, `/resend-verification`, `GET /sessions`, `DELETE /sessions/:id` | 1.2 |
| **`/api/health` & `/api/docs`** | `GET /api/health` | `NEW`: `GET /api/health/ready`, `GET /api/docs`, `GET /api/docs.json` | 1.4, 1.6 |
| **`/api/skills`** | None | `NEW`: `GET /search`, `POST /api/admin/skills`, `PUT /api/admin/skills/:id` | 2.3 |
| **`/api/student`** | `GET /dashboard`, `/dashboard/stats`, `/analytics`, `/saved-jobs`, `/applications`, `/profile`, `/resumes`, `/resumes/:id/access`, `POST /jobs/:id/save`, `/resumes`, `PUT /profile`, `DELETE /saved-jobs/:id`, `/resumes/:id`, `PATCH /resumes/:id/default` | `MODIFIED`: `POST /resumes` (multipart), `PUT /profile` (normalization), `GET /analytics` (date filters). `NEW`: `POST /resumes/:id/parse`, `GET /resumes/parse-jobs/:jobId`, `POST /resumes/parse-jobs/:jobId/apply`, `PATCH /profile/skills/verify`, `GET /recommendations`, `POST /recommendations/:jobId/feedback`, `GET /skill-gap`, `PATCH /skill-gap/:roadmapId/skills/:slug` | 1.2, 2.1, 2.2, 2.5, 2.6, 5.6 |
| **`/api/jobs`** | `GET /`, `/:id`, `/:id/skill-match`, `POST /:id/save`, `/:id/apply`, `GET /:id/application-status` | `MODIFIED`: `GET /` (indexed faceted search), `GET /:id/skill-match` (semantic hybrid match) | 2.4, 5.5 |
| **`/api/recruiter`** | `GET /dashboard`, `/dashboard/stats`, `/profile`, `/analytics`, `/jobs`, `/jobs/:id`, `/candidates`, `/applications`, `/candidates/:id`, `POST /jobs`, `/candidates/:id/interview`, `/candidates/:id/notes`, `PUT /profile`, `/jobs/:id`, `PATCH /jobs/:id/publish`, `/jobs/:id/close`, `/candidates/:id/stage`, `DELETE /jobs/:id` | `MODIFIED`: `PATCH /candidates/:id/stage` (state machine), `GET /candidates` (indexed search), `GET /analytics` (BI). `NEW`: `POST /candidates/bulk-stage`, `GET /jobs/:jobId/board`, `GET /jobs/:jobId/ranked-candidates`, `PATCH /candidates/:id/ranking-override`, `GET /candidates/:id/timeline`, `PUT /settings/automation`, `GET /analytics/export.csv`, `/pipelines/*` | 3.1–3.7, 4.5, 5.5, 5.6 |
| **`/api/assessments`** | None | `NEW`: `POST /`, `POST /:id/assign`, `GET /student`, `POST /submissions/:id/submit`, `PATCH /submissions/:id/grade` | 3.4 |
| **`/api/interviews`** | None (embedded in `Application`) | `NEW`: `POST /`, `GET /application/:applicationId`, `PATCH /:id/reschedule`, `POST /:id/feedback`, `GET /:id/ics` | 3.5 |
| **`/api/ai`** | None | `NEW`: `/conversations/*` (SSE), `POST /resume-review`, `GET /resume-review/history`, `/interview-prep/*`, `/mock-interviews/*`, `POST /analyze-jd` | 4.1–4.6 |
| **`/api/messages`** | None | `NEW`: `GET/POST /conversations`, `GET/POST /conversations/:id`, `PATCH /conversations/:id/read` | 5.4 |
| **`/api/notifications`** | `GET /`, `PATCH /read-all`, `PATCH /:id/read` | `MODIFIED`: Emits Socket.IO real-time events (`notification:new`, `notification:read`) alongside REST | 5.3 |
| **`/api/admin`** | `GET /dashboard`, `/analytics`, `/users`, `/jobs`, `/settings`, `/audit-logs`, `PATCH /users/:id/suspend`, `/users/:id/activate`, `/jobs/:id/approve`, `PUT /settings`, `DELETE /jobs/:id` | `NEW`: `GET /analytics/recommendations`, `GET /analytics/ai-usage`, `GET /analytics/export.csv`, `GET /queues/stats`, `POST /queues/:name/retry-failed`, `GET /system/metrics` | 2.7, 4.7, 5.2, 5.6, 6.2 |

---

## G. Security and Privacy Considerations

| Security Domain | Controls & Architectural Guarantees |
| :--- | :--- |
| **Authentication** | Short-lived 15m access JWT + opaque rotating 7d refresh token (SHA-256 hashed in `RefreshToken`); token-family reuse detection revokes all sessions on replay; persistent `jti` revocation in Redis/MongoDB; bcrypt (12 rounds); constant-time password reset responses; email verification. |
| **Authorization & IDOR Prevention** | Strict `authenticateToken` + `requireRole(...)` middleware on all REST routes and Socket.IO handshakes; every `:id` resource (`Application`, `Resume`, `Conversation`, `Interview`, `AIConversation`, `MockInterviewSession`, `HiringPipeline`) enforces ownership or participant verification at the database query layer. |
| **Resume Privacy** | Resumes uploaded as `authenticated` private Cloudinary raw assets; never exposed via guessable public URLs; served exclusively via short-lived (5 min) signed URLs from `GET /api/student/resumes/:id/access` after verifying requestor is the student owner, the recruiter for a job the student applied to, or an admin. |
| **AI Data Handling** | PII scrubber strips phone numbers, emails, and street addresses before sending resumes/profiles to external LLM APIs; prompt-injection delimiters separate user content from system instructions; zero user PII logged to `AIUsageLog` or Pino; API keys live strictly server-side (`server/src/config/env.js`). |
| **File Upload Security** | `multer` memory buffer cap (5 MB), single-extension allowlist (`.pdf`, `.docx`), binary magic-byte inspection via `file-type` (blocking disguised executables/scripts/SVGs), and sanitized filenames. |
| **Recruiter Data Access** | Recruiters can only query applications, interviews, timelines, and conversations for jobs where `job.recruiterId === req.user.id`; students never receive `recruiter_only` notes, internal rubric scores, or `aiRanking` internal probes. |
| **Candidate Ranking Fairness** | Demographic/PII blinding before LLM scoring (strips name, email, avatar, gender); AI scores are strictly advisory with explainable sub-scores and manual recruiter overrides; AI is **architecturally prohibited** from mutating `Application.status` automatically. |
| **Auditability** | Immutable `AuditLog` (security/admin actions) and `ApplicationActivity` (every ATS stage move, override, assessment, interview) correlated with `X-Request-Id` and actor identity; secrets/passwords stripped before write. |
| **Rate Limiting & Abuse Protection** | Multi-tier `express-rate-limit` (Redis-backed in Phase 5.1) behind `trust proxy = 1`: global API limit, strict auth/reset/delete limit, and dedicated per-user AI rate + daily token quota guard. |

---

## H. Risk and Complexity Assessment

| Phase | Complexity | Technical Risk | External Dependencies | Expected Effort | Testing Difficulty |
| :--- | :---: | :--- | :--- | :---: | :--- |
| **Phase 1: Foundation, Security & Readiness** | **Medium** | **High** — Refactoring 5 sync JSON stores to async Mongoose touches every controller and test suite. | MongoDB Atlas, Cloudinary, Resend | 2–3 weeks | **Medium** (Requires `MongoMemoryReplSet` setup) |
| **Phase 2: Intelligent Resume & Recommendations** | **High** | **Medium** — PDF/DOCX layout variance, embedding dimensionality & Atlas Vector Search index config. | LLM/Embedding API, Atlas Vector Search | 3–4 weeks | **High** (Requires golden IR benchmark fixtures) |
| **Phase 3: Advanced ATS** | **High** | **Medium** — Dynamic per-job pipelines + Kanban optimistic UI rollback + multi-round interview schema migration. | None (internal domain logic) | 3–4 weeks | **Medium** (State-machine & DnD UI interaction tests) |
| **Phase 4: AI Career & Recruiter Tools** | **High** | **High** — LLM latency, structured JSON reliability, prompt injection, token cost control, fairness governance. | OpenAI / Gemini API | 3–4 weeks | **High** (Requires deterministic `MockAdapter` + PII blinding tests) |
| **Phase 5: Scalability, Real-Time & Performance** | **Very High** | **High** — Cache invalidation bugs, BullMQ worker lifecycle on Render, Socket.IO auth & reconnect edge cases. | Redis (Render Key Value / Upstash) | 3–4 weeks | **High** (Async queues, WebSockets, concurrency tests) |
| **Phase 6: Polish, Observability & Presentation** | **Medium** | **Low** — E2E flakiness in CI and load-test environment parity. | Sentry, Playwright, k6, Render | 2 weeks | **Medium** (Full browser E2E + k6 load scripts) |

---

## I. Progress Tracking

> Update each subphase checklist as work progresses. Do not mark a subphase as **Implemented** or **Tested and verified** until its acceptance criteria are objectively satisfied.

### Phase 1: Foundation, Security and Production Readiness
- **1.1 Existing Codebase Audit and Technical Debt Resolution:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-28):* Refactored `jobStore.js`, `studentStore.js`, `recruiterStore.js`, `adminStore.js`, `analyticsStore.js`, `userStore.js`, `notificationStore.js`, and `auditLogger.js` to eliminate all `fs.writeFileSync` persistence in `server/src/`; added `EmailLog` model (with 90-day TTL & `idempotencyKey` indexes), `AppError`, `asyncHandler`, canonical `applicationStatus` constants (backend & frontend), dedicated `RecruiterSettings.jsx`, and fixed login email dispatch, `sessionStorage` token lookup, and startup `bcrypt.hashSync`. Removed unused `src/components/shared/DevRoleSwitcher.jsx`. *Note:* Automated tests executed against in-memory non-production store mode because no live `MONGODB_URI` is configured in this environment; live MongoDB Atlas persistence should be verified once `MONGODB_URI` is provided in deployment/staging.
- **1.2 Authentication and Security Hardening:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-28):* Implemented 15m access JWT + 7d rotating HTTP-only refresh tokens (`RefreshToken` model with TTL & reuse detection), persistent `RevokedToken` `jti` revocation, password reset (`/api/auth/forgot-password`, `/api/auth/reset-password`, `ForgotPasswordPage`, `ResetPasswordPage`), email verification (`/api/auth/verify-email`, `/api/auth/resend-verification`, `VerifyEmailPage`, `StudentProfile` verification banner), binary magic-byte resume upload (`multer` + `file-type` + official `cloudinary` private `authenticated` upload & signed download URLs), double-submit CSRF protection (`csrf.middleware.js`), frontend silent refresh with concurrent 401 queuing (`apiClient.js`), active session management (`ActiveSessionsSection.jsx`), and rate limits across auth/recovery/upload endpoints. *External Integration Note:* Live MongoDB Atlas, live Resend API, and live Cloudinary API uploads were not invoked against external production accounts in this local test environment (non-production simulated adapters were verified; live external credentials must be configured in staging/production).
- **1.3 Database Optimization:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-29):* Added ESR compound indexes to `Job`, `Application`, `AuditLog`, and `User`; created production-safe `server/src/scripts/syncIndexes.js` (`npm run db:indexes`, supporting `--dry-run`); implemented MongoDB ACID transaction helper `server/src/utils/withTransaction.js` with explicit standalone-MongoDB detection and integrated transactional execution into `applyToJob`, `withdrawApplication`, `updateCandidateStage`, and `deleteAccount`; standardized pagination (`server/src/utils/pagination.js`, `MAX_LIMIT = 50`) and `.lean()` / `.select()` projections across read stores; implemented soft-archival (`isArchived`, `deletedAt`) for `Job` and `User`; documented architecture in `docs/DATABASE.md`; verified all 8 core queries use `IXSCAN` (zero `COLLSCAN`, 1:1 `nReturned === keysExamined === docsExamined`) and ACID commit/rollback against a real MongoDB 8.3.4 replica set via `MongoMemoryReplSet` in `server/tests/phase1_3.test.js`. *Deployment Note:* Run `npm --prefix server run db:indexes -- --dry-run` before `npm --prefix server run db:indexes` against production MongoDB Atlas during deployment.
- **1.4 API Documentation:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-29):* Installed `swagger-jsdoc` and `swagger-ui-express`; created `server/src/config/swagger.js` with OpenAPI `3.1.0` definition, Bearer JWT + HTTP-only cookie + double-submit CSRF security schemes, reusable component schemas (`User`, `Job`, `Application`, `PaginationMeta`, `ErrorResponse`, `StudentProfile`, `RecruiterProfile`, `Notification`, `ResumeMetadata`, `AuditLog`, `SessionInfo`, and request DTOs), and standardized `400`/`401`/`403`/`404`/`409`/`429`/`500` error responses; annotated all 74 active `/api/*` endpoints across `app.js` and all 7 route modules with `@openapi` JSDoc; mounted `/api/docs` (with route-scoped Swagger CSP) and `/api/docs.json` gated by `ENABLE_API_DOCS` in production; added `server/src/scripts/validateOpenApi.js` (`npm --prefix server run docs:validate`, integrated into `.github/workflows/ci.yml`), `server/tests/phase1_4.test.js`, README docs, and footer link in `PublicLayout.jsx`. *Note:* All automated HTTP/Supertest checks for `/api/docs/`, `/api/docs.json`, CSP headers, and 100% route coverage (`74/74`) passed; interactive Chrome browser rendering could not be executed in this environment because Chrome DevTools remote debugging was not enabled on the host.
- **1.5 Advanced Testing:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-29):* Added isolated `MongoMemoryReplSet` test infrastructure (`server/tests/globalSetup.js`, `server/tests/setup.js` with `assertSafeTestUri` production-URI guard, `server/tests/helpers.js`, `server/vitest.config.js`); created structured backend suites (`auth.test.js`, `student.test.js`, `recruiter.test.js`, `admin.test.js`, `security.test.js`, `transactions.test.js`) alongside existing regression suites (11 files, 87/87 tests passing with zero `server/data/*.json` side effects); created frontend integration suites (`src/tests/authRefresh.test.jsx`, `src/tests/recruiterWorkflow.test.jsx` — 8 files, 52/52 tests passing); installed and configured `@vitest/coverage-v8@5.0.5` enforcing >= 70% frontend line coverage (`72.27%` achieved) and >= 75% backend line/statement coverage (`77.74%` lines / `76.11%` statements achieved); updated root & server `package.json` scripts, `.github/workflows/ci.yml` with coverage enforcement + artifact uploads, and `README.md`.
- **1.6 Production Deployment Improvements:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-29):* Replaced manual env checks in `server/src/config/env.js` with fail-fast Zod schema validation (`validateEnv`, `envSchema`) that never echoes secret values; added zero-dependency structured production-safe logger (`server/src/utils/logger.js`) with automatic credential/token redaction and integrated it into `server/server.js`; implemented real `pingDatabase()` in `server/src/config/database.js` and upgraded `/api/health` (liveness + DB ping latency) plus new `/api/health/ready` (readiness: DB ping, memory headroom, `dist/index.html` presence) with OpenAPI 3.1 docs (`75/75` = 100% route coverage); created native-fetch `scripts/smoke-test.mjs` and verified 6/6 live checks against the built single-service server; hardened `.github/workflows/ci.yml` with `npm audit --audit-level=high --omit=dev` (0 high/critical after non-breaking `npm audit fix`), OpenAPI validation, isolated `MongoMemoryReplSet` DB index dry-run, and live single-service smoke test; added `server/tests/phase1_6.test.js` (12/12 backend files, 98/98 tests, 77.68% lines / 75.97% statements; 8/8 frontend files, 52/52 tests, 72.58% lines) and updated `README.md`. *Note:* Live remote Render URL smoke testing remains pending until deployed to Render.

### Phase 2: Intelligent Resume Processing and Job Recommendations
- **2.1 AI-Powered Resume Parsing:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-30):* Installed `pdf-parse@2.4.5` and `mammoth@1.13.1`; created `ResumeParseJob` model (`{ userId: 1, createdAt: -1 }` & `{ userId: 1, resumeId: 1, createdAt: -1 }` indexes synced in `syncIndexes.js`) and added `certifications` to `StudentProfile`; added `downloadBuffer` to `cloudinaryService.js` reusing private authenticated asset storage; built `resumeTextExtractor.js` (binary magic-byte check, 50k char cap, scanned PDF <50-char warning, corruption/timeout handling), `resumeParserService.js` (pluggable AI adapter, JSON fence recovery, strict `.strict()` Zod validation, SHA-256 `rawTextHash`, transactional non-destructive profile merge), and 3 student endpoints (`POST /api/student/resumes/:id/parse`, `GET /api/student/resumes/parse-jobs/:jobId`, `POST /api/student/resumes/parse-jobs/:jobId/apply`) with OpenAPI 3.1 docs (`78/78` = 100% coverage); built `ResumeParseReviewModal.jsx` and wired `"Parse & Auto-Fill Profile"` in `StudentProfile.jsx`. *Benchmark Note:* Synthetic 3-fixture benchmark achieved 100.0% (21/21) text extraction accuracy and 95.2% (20/21) structured skill accuracy using the deterministic local parser; live external LLM provider accuracy remains to be benchmarked once a live `OPENAI_API_KEY` / `AI_PROVIDER_API_KEY` is configured.
- **2.2 Candidate Profile Intelligence:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-30):* Enhanced `StudentProfile` (`normalizedSkills[]`, `totalExperienceMonths`, `primaryDomain`, `profileVersion`, `completeness`, and `{ 'normalizedSkills.canonicalName': 1 }` index while preserving flat `skills[]`); implemented `profileIntelligenceService.js` (90.24% line coverage) and `domainInferenceService.js` (97.22% line coverage) with duplicate merging, multi-source provenance (`manual`/`parsed`/`project`), inclusive-month overlap-free experience calculation, weighted domain inference (`Other` fallback on low evidence), and 0–100 completeness scoring with prioritized improvement suggestions; integrated enrichment into `PUT /api/student/profile` (stripping client-tampered derived fields) and Phase 2.1 `applyVerifiedParseJob`; added `PATCH /api/student/profile/skills/verify` with `.strict()` Zod validation and OpenAPI 3.1 docs (`79/79` = 100% route coverage); built `ProfileCompletenessCard.jsx` and upgraded `StudentProfile.jsx` with categorized skills, verified/unverified badges, source labels, one-click Verify/Reject actions, Primary Domain, and formatted Total Experience. *Phase 2.3 Dependency Note:* Because Phase 2.3 (`Skill` collection, `skillTaxonomyService.js`, admin CRUD, and taxonomy autocomplete) has not been implemented yet, `profileIntelligenceService.js` uses a clean pluggable compatibility adapter over `server/src/utils/skillMatcher.js` (`skillId: null` until Phase 2.3 is implemented). Verified with 14/14 backend suites (112/112 tests, 80.11% lines / 77.92% statements), 10/10 frontend suites (56/56 tests, 72.58% lines), 0 ESLint errors, clean Vite build, and 12-model / 49-index isolated dry-run.
- **2.3 Skill Taxonomy and Normalization:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-30):* Created `server/src/models/Skill.js` (unique `canonicalName`, case-insensitive `canonicalNameLower`, stable `slug`, 18 controlled `SKILL_CATEGORIES`, `aliases`/`aliasesNormalized`, `parentSkillSlug`, `relatedSlugs`, URL-validated `learningResources`, `demandScore`, `learningTips`, `estHours`, `isActive`, and text/lookup indexes synced in `syncIndexes.js` across 13 models); curated 520 distinct skills across 6 modular domain files under `server/src/db/skillsData/` with idempotent `bulkWrite` seeder `server/src/db/seedSkills.js` (`npm --prefix server run db:seed-skills`); built `server/src/services/skillTaxonomyService.js` (83.98% line coverage) with O(1) in-memory alias cache, conservative Damerau-Levenshtein fuzzy matching, cycle-safe hierarchy traversal, and proximity scoring (`1.0` exact/alias, `0.6` parent-child, `0.4` related/sibling, `0` unrelated); removed hardcoded `SYNONYM_MAP`/`SKILL_RECOMMENDATIONS` from `skillMatcher.js` and `CANONICAL_METADATA` from `profileIntelligenceService.js`, migrating both directly to `skillTaxonomyService.js`; added `GET /api/skills/search`, `GET /api/admin/skills`, `POST /api/admin/skills`, `PUT /api/admin/skills/:id`, and transactional `POST /api/admin/skills/merge` with strict Zod validation, audit logging, and OpenAPI 3.1 docs (`84/84` = 100% route coverage); built `SkillAutocompleteInput.jsx`, integrated into `StudentProfile.jsx` and `RecruiterJobCreate.jsx`, and created `AdminSkills.jsx` at `/admin/skills`. *Benchmark & Verification:* Repeatable server-side search benchmark (`server/src/scripts/benchmarkSkillSearch.js`) across 520 seeded MongoDB skills (1,083 aliases) measured 43.986 ms cold-cache, **1.547 ms warm-cache avg**, and **4.769 ms warm-cache p95** (< 30 ms target); 15/15 backend suites (120/120 tests, 79.76% lines / 77.70% statements), 11/11 frontend suites (58/58 tests, 72.65% lines), 0 ESLint errors, and clean Vite build (3.32s).
- **2.4 Semantic Job Matching:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-30):* Added `select: false` vector embedding fields (`profileEmbedding`/`jobEmbedding`, `embeddingModel`, `embeddingDimensions`, `embeddingContentHash`, `embeddingStatus`, `embeddingUpdatedAt`) with `toJSON` stripping to `StudentProfile` and `Job`; created `server/src/services/embeddingService.js` (OpenAI `text-embedding-3-small` 1536d & Gemini `text-embedding-004` 768d provider adapter, PII-safe canonical text builders, exact `cosineSimilarity`, and deduplicated non-blocking background refresh with stale-hash tracking); created `server/src/services/semanticMatcherService.js` implementing 4-factor hybrid scoring (`40%` semantic + `35%` taxonomy skills + `15%` experience/education + `10%` location/work-mode) with renormalized fallback (`58.3%`/`25%`/`16.7%`, `semantic: null`) whenever embeddings are unavailable/stale/incompatible; created `server/src/scripts/backfillEmbeddings.js` (`npm --prefix server run embeddings:backfill`, supporting `--dry-run`); upgraded `GET /api/jobs/:id/skill-match`, `GET /api/jobs/:id`, OpenAPI 3.1 docs (`84/84` = 100% coverage), and `SkillMatchWidget.jsx` (Semantic Hybrid Match vs honest Skill-based fallback matching UI with 4 sub-score bars and expandable breakdown). *Dependency & Deployment Notes:* Phase 4.7 (central LLM Gateway) and Phase 5.2 (BullMQ async queues) are not yet implemented, so Phase 2.4 uses an isolated provider adapter and non-blocking `setImmediate` refresh helper designed for drop-in migration; MongoDB Atlas Vector Search (`job_embedding_idx`) is documented in `docs/DATABASE.md` for production Atlas deployment (local/test MongoDB uses direct stored-vector cosine similarity). Verified with 16/16 backend suites (126/126 tests, 79.51% lines / 77.23% statements), 12/12 frontend suites (60/60 tests, 72.65% lines), 0 ESLint errors, clean Vite build (7.39s), and server-side benchmark (`computeMatch()` 1.094 ms avg / 1.917 ms p95; 1536d cosine similarity 0.395 ms avg).
- **2.5 Personalized Job Recommendation Engine:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2026-12-31):* Created `RecommendationFeedback` model (`{ userId: 1, jobId: 1, action: 1 }`, `{ createdAt: -1, action: 1 }`, `{ userId: 1, action: 1, createdAt: -1 }`, and unique `rec_feedback_dedupe_idx` synced across 14 models in `syncIndexes.js`); built `server/src/services/recommendationService.js` (85.00% line coverage) with two-stage candidate retrieval (`retrieveVectorCandidates` Atlas `$vectorSearch` adapter + `retrieveFallbackCandidates` capped at 50 active non-expired/non-applied/non-dismissed jobs), multi-factor re-ranking (Phase 2.4 `semanticMatcherService`, 14-day exponential freshness decay, student-scoped behavioral boost, capped repeated-dismissal penalty), cold-start mode (`matchScore: null`, profile completion prompt), and student-scoped 2-minute in-process caching invalidated on profile/save/apply/feedback mutations; added `GET /api/student/recommendations` and `POST /api/student/recommendations/:jobId/feedback` (validating server-recorded impressions to block score tampering and cross-student abuse) with strict Zod validation and OpenAPI 3.1 docs (`86/86` = 100% route coverage); upgraded `studentService.js`, `StudentDashboard.jsx` (live cards, reasons, missing skills, cold-start banner, Not Interested dismissal), and `StudentJobs.jsx` (`Recommended for You` sort mode with reason chips & dismissal). *Verification & Dependency Notes:* Local MongoDB fallback retrieval was tested and verified (**17/17 backend suites, 130/130 tests, 80.02% lines / 77.75% statements; 13/13 frontend suites, 63/63 tests, 72.65% lines**); Top-10 uncached p95 benchmark across 50 jobs with 1536d embeddings measured **60.719 ms** (**PASS < 300 ms**; cached p95 **0.010 ms**). Atlas `$vectorSearch` (`ATLAS_VECTOR_SEARCH_ENABLED=true` + `job_embedding_idx`) was NOT executed against a live Atlas cluster in this local environment; Redis caching remains deferred to Phase 5.1 (in-process TTL cache active).
- **2.6 Skill Gap Analysis:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2027-01-01):* Created `server/src/models/LearningRoadmap.js` (with `{ userId: 1, updatedAt: -1 }`, `{ userId: 1, targetJobId: 1 }`, `{ userId: 1, targetRole: 1 }` indexes registered in `syncIndexes.js` across 15 models); built `server/src/services/skillGapService.js` (88.51% line coverage) supporting job-level and role-level analysis (using verified student skills only, real DB demand frequencies across top-N active jobs, configurable priority scoring, Kahn's topological prerequisite sort ensuring `JavaScript -> React -> Next.js` and `Docker -> Kubernetes` with cycle detection, and curated hour-balanced milestones with zero fabricated URLs); added `GET /api/student/skill-gap?jobId=&role=` and `PATCH /api/student/skill-gap/:roadmapId/skills/:slug` (strict Zod validation, IDOR ownership checks, milestone/status persistence, and explicit verified profile sync triggering recommendation cache invalidation + embedding refresh) with OpenAPI 3.1 docs (`88/88` = 100% route coverage); built `src/pages/student/StudentSkillGap.jsx` (`/student/skill-gap`), added sidebar navigation in `StudentLayout.jsx`, and added the `"Generate Learning Roadmap"` CTA to `SkillMatchWidget.jsx` + `StudentJobDetail.jsx`. Verified with 18/18 backend suites (134/134 tests, 80.94% lines / 78.69% statements), 14/14 frontend suites (65/65 tests, 72.47% lines), 0 ESLint errors, clean Vite build (`StudentSkillGap` 15.19 kB), and 15-model index dry-run. *Note:* Optional LLM project-idea enrichment remains deferred until Phase 4.7 LLM Gateway is implemented; deterministic curated milestone templates are active.
- **2.7 Recommendation Evaluation:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2027-01-01):* Created 32-candidate × 30-job (`960` graded `0–3` pairs) synthetic benchmark dataset (`server/tests/eval/recommendation_benchmark.json`) and reproducible offline evaluation CLI (`server/src/scripts/evaluateRecommendations.js`, `npm --prefix server run eval:recommendations`) comparing production `skillMatcher.js` vs. `semanticMatcherService.js` — measured Precision@5 `44.38% -> 50.00%` (`+5.62 pp`), Precision@10 `25.94% -> 27.50%` (`+1.56 pp`), Recall@10 `94.01% -> 99.22%` (`+5.21 pp`), NDCG@10 `87.29% -> 95.61%` (`+8.32 pp`), quality gate **PASS**; added Admin-only `GET /api/admin/analytics/recommendations?range=7d|30d|90d|all` in `analytics.controller.js` + `admin.routes.js` + OpenAPI 3.1 (`89/89` = 100% route coverage) using MongoDB `$facet` aggregation over `RecommendationFeedback` (`{ createdAt: -1, action: 1 }`); added **"Recommendation Quality"** section to `AdminReports.jsx` with date-range filters, 5 live KPI cards, daily trend & rank-position Recharts charts, and honest loading/empty/error states; verified with 19/19 backend suites (145/145 tests, 81.99% lines / 79.82% statements), 15/15 frontend suites (70/70 tests, 72.47% lines), 0 ESLint errors, clean Vite build, and 15-model index dry-run.

### Phase 3: Advanced Applicant Tracking System (ATS)
- **3.1 Advanced Recruitment Pipeline:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2027-01-01):* Standardized 9 canonical stages (`applied`, `screening`, `shortlisted`, `assessment`, `interview`, `offer`, `hired`, `rejected`, `withdrawn`) across backend & frontend; created `server/src/services/pipelineStateMachine.js` (`90.77%` line coverage) enforcing `ALLOWED_TRANSITIONS`, terminal-stage immutability, required rejection reasons, optional offer metadata validation, atomic `transitionStage()`, and all-or-nothing `bulkTransitionStages()` (`MAX_BULK_BATCH_SIZE = 50`); expanded `Application.js` (`currentStageId`, `rejectionReason`, `hiredAt`, `offerDetails`, `stageHistory`) and `Job.js` (`stageCounts`); routed `PATCH /api/recruiter/candidates/:id/stage` and new `POST /api/recruiter/candidates/bulk-stage` through the state machine with strict Zod validation and OpenAPI 3.1 docs (`90/90` = 100% route coverage); created idempotent legacy migration `server/src/db/migrations/001_normalize_application_stages.js` (`--dry-run` and execute modes); upgraded `StudentApplications.jsx` (7-step truthful progression stepper + Rejected/Withdrawn banners), `RecruiterCandidates.jsx` (allowed-stage dropdown, required Rejection Reason modal, terminal locks), and `RecruiterApplications.jsx`. Verified with 20/20 backend suites (154/154 tests, 82.51% lines / 80.40% statements), 16/16 frontend suites (74/74 tests, 73.20% lines), 0 ESLint errors, and clean Vite build (4.99s).
- **3.2 Configurable Hiring Stages:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2027-01-01):* Created `server/src/models/HiringPipeline.js` (`{ recruiterId: 1, jobId: 1 }` & `{ recruiterId: 1, isDefault: 1 }` indexes synced across 16 models in `syncIndexes.js`) and added `Job.pipelineId`; implemented `pipelineService.js`, `pipeline.controller.js`, `pipeline.routes.js`, and `pipeline.validator.js` exposing `GET/POST /api/recruiter/pipelines`, `PUT /api/recruiter/pipelines/:id`, and `GET/PUT /api/recruiter/jobs/:jobId/pipeline` (OpenAPI 3.1: `95/95` = 100% route coverage) with recruiter ownership isolation, independent job-specific cloning, idempotent legacy job default-pipeline initialization, and HTTP `409 STAGE_HAS_ACTIVE_CANDIDATES` active-candidate protection; upgraded `pipelineStateMachine.js` (`88.03%` line coverage) for dynamic per-job pipeline transition validation while keeping `status` mapped to `canonicalCategory` for analytics compatibility; built `@dnd-kit/sortable` `PipelineBuilderModal.jsx` + `pipelineDefaults.js` and integrated into `RecruiterJobCreate.jsx`, `RecruiterJobDetail.jsx`, and `recruiterService.js`. Verified with 21/21 backend suites (158/158 tests, 81.95% lines / 79.96% statements), 17/17 frontend suites (78/78 tests, 73.39% lines), 0 ESLint errors, clean Vite build, and 16-model index dry-run.
- **3.3 Kanban Recruitment Board:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2027-01-02):* Added `{ jobId: 1, currentStageId: 1, updatedAt: -1 }` compound index to `Application.js` (39 schema indexes verified across 16 models); implemented `GET /api/recruiter/jobs/:jobId/board` (`recruiter.controller.js`, `recruiter.routes.js`, OpenAPI 3.1 `96/96` = 100%) using 2 batched `.lean()` queries with dynamic `HiringPipeline` column generation and idempotent legacy pipeline fallback; created `KanbanBoard.jsx`, `KanbanColumn.jsx`, `CandidateKanbanCard.jsx`, `BulkActionToolbar.jsx`, and `src/utils/kanbanHelpers.js` using `@dnd-kit/core` (mouse/touch/keyboard DnD, ARIA announcements, optimistic updates + automatic rollback on 400/403/404/409/network errors, required rejection reason modal, atomic single-request bulk move/reject for 10+ candidates, and client-side name/skill/match filters); integrated List View / Kanban Board switcher into `RecruiterCandidates.jsx` and `RecruiterJobDetail.jsx`. *Deferred Dependency:* Live multi-recruiter Socket.IO sync remains deferred to Phase 5.3 (not yet implemented). Verified with 22/22 backend suites (161/161 tests, 82.04% lines / 80.04% statements), 18/18 frontend suites (82/82 tests, 73.39% lines), 0 ESLint errors, and clean Vite build.
- **3.4 Assessment Management:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2027-01-02):* Created `server/src/models/Assessment.js` and `server/src/models/AssessmentSubmission.js` (unique `{ assessmentId: 1, applicationId: 1 }`, `{ studentId: 1, status: 1, dueAt: 1 }`, `{ recruiterId: 1, jobId: 1, status: 1 }` synced across 18 models / 36 indexes in `syncIndexes.js`); implemented `assessmentService.js`, `assessment.controller.js`, `assessment.routes.js`, and `assessment.validator.js` exposing `POST /api/assessments`, `GET /api/assessments/job/:jobId`, `POST /api/assessments/:id/assign`, `GET /api/assessments/student`, `POST /api/assessments/submissions/:id/submit`, and `PATCH /api/assessments/submissions/:id/grade` (OpenAPI 3.1 `102/102` = 100% route coverage) with strict RBAC/IDOR checks, executable URL blocking, inclusive server-time deadline enforcement (`now <= dueAt` / `400 ASSESSMENT_DEADLINE_EXCEEDED`), server-derived pass/fail grading, safe `pipelineStateMachine` auto-advancement (preserving valid grades with clear warning if transition is blocked), audit logging, and idempotent `assessmentAssigned` / `assessmentGraded` email + in-app notifications; built `AssessmentManagerModal.jsx`, `AssessmentGradingDrawer.jsx`, and `StudentAssessments.jsx` (`/student/assessments`) integrated into `RecruiterJobDetail.jsx`, `RecruiterCandidates.jsx`, `StudentLayout.jsx`, and `AppRoutes.jsx`. Verified with 23/23 backend suites (164/164 tests, 81.64% lines / 79.71% statements), 19/19 frontend suites (85/85 tests, 73.21% lines), 0 ESLint errors, clean Vite build (4.76s), and 18-model index dry-run.
- **3.5 Advanced Interview Management:** [ ] Not started | [ ] In progress | [x] Implemented | [x] Tested and verified
  - *Implementation Notes (2027-01-02):* Created `server/src/models/Interview.js` with `{ applicationId: 1, roundNumber: 1 }`, `{ recruiterId: 1, scheduledAt: 1 }`, and `{ studentId: 1, scheduledAt: 1 }` indexes synced across 19 models / 39 indexes in `syncIndexes.js`; added idempotent legacy migration `server/src/db/migrations/002_migrate_legacy_interviews.js` (`npm --prefix server run db:migrate:interviews`, supports `--dry-run`, preserves original `Application.interview`); built pure Node.js RFC 5545 `server/src/utils/icsGenerator.js` (`95.38%` lines) with UTC timestamps, escaping, and 75-octet line folding; implemented `interview.validator.js`, `interviewService.js` (`91.66%` lines), `interview.controller.js`, and `interview.routes.js` exposing `POST /api/interviews`, `GET /api/interviews/student`, `GET /api/interviews/application/:applicationId`, `PATCH /api/interviews/:id/reschedule`, `POST /api/interviews/:id/feedback`, and `GET /api/interviews/:id/ics` (OpenAPI 3.1 `108/108` = 100% route coverage) with overlap conflict detection (`409 INTERVIEW_SCHEDULE_CONFLICT`), non-destructive `rescheduleHistory`, structured 1–5 rubric scorecards, strict backend redaction of all feedback fields from student responses, `.ics` email attachments via `emailService.js`, and backward-compatible delegation from `POST /api/recruiter/candidates/:id/interview`; built `src/services/interviewService.js`, `InterviewRoundsPanel.jsx`, `InterviewFeedbackModal.jsx`, and integrated multi-round schedules + `"Add to Calendar (.ics)"` into `RecruiterCandidates.jsx`, `StudentApplications.jsx`, and `StudentDashboard.jsx`. Verified with 24/24 backend suites (168/168 tests, 82.25% lines / 80.35% statements), 20/20 frontend suites (88/88 tests, 73.21% lines), 0 ESLint errors, clean Vite build (6.84s), and 19-model index dry-run.
- **3.6 Recruitment Automation:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **3.7 Candidate History and Audit Trail:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified

### Phase 4: AI Career Assistant and Intelligent Recruiter Tools
- **4.1 AI Career Assistant:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **4.2 AI Resume Improvement:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **4.3 AI Interview Preparation:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **4.4 AI Mock Interview System:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **4.5 AI-Assisted Candidate Ranking:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **4.6 AI Job Description Analyzer:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **4.7 LLM Integration Architecture:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified

### Phase 5: Backend Scalability, Real-Time Features and Performance
- **5.1 Redis Integration:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **5.2 Background Job Processing:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **5.3 Real-Time Notification System:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **5.4 Messaging System:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **5.5 Advanced Search and Filtering:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **5.6 Advanced Analytics and Business Intelligence:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **5.7 Performance Optimization:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified

### Phase 6: Final Polish, Observability and Professional Presentation
- **6.1 UI/UX Improvements:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **6.2 Observability:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **6.3 Advanced Testing:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **6.4 CI/CD Improvements:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **6.5 Documentation:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **6.6 Project Demonstration:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified
- **6.7 Final Resume Optimization:** [ ] Not started | [ ] In progress | [ ] Implemented | [ ] Tested and verified

---

## J. Final Project Vision

Upon completion of all six phases, **SkillBridge** evolves from a solid full-stack job portal into an intelligent, production-grade career & recruitment platform:

- **Student Experience:** Students upload a PDF/DOCX resume once, verify AI-extracted profile sections in seconds, discover semantically ranked jobs with transparent multi-factor match explanations, follow prerequisite-ordered skill-gap roadmaps, practice with an AI Career Assistant, Resume Improver, and adaptive Mock Interviewer, complete assigned assessments, track multi-round interviews with `.ics` calendar invites, and chat with recruiters in real time.
- **Recruiter Experience:** Recruiters paste raw job descriptions to auto-generate taxonomy-normalized listings, design custom hiring pipelines, triage candidates on a live drag-and-drop Kanban board with explainable AI fit insights and manual overrides, assign and grade assessments, run structured multi-round interview scorecards, automate reminders and stage notifications, and inspect MongoDB-aggregated hiring funnels and Time-to-Hire BI dashboards with CSV exports.
- **Administrator Experience:** Administrators govern platform trust and safety with RBAC moderation, extensible Skill Taxonomy CRUD, correlated `AuditLog` trails, BullMQ dead-letter queue controls, online Recommendation Precision/CTR metrics, and FinOps LLM token/cost telemetry.
- **AI Capabilities:** Governed by a provider-agnostic LLM Gateway with PII scrubbing, prompt-injection safeguards, Zod-validated structured outputs, token budgets, content-hash caching, and strict human-in-the-loop oversight.
- **Backend Architecture & Scalability:** 100% MongoDB Atlas persistence with ACID transactions and Atlas Vector/Text Search, Redis cache-aside and distributed rate limiting, BullMQ async workers, authenticated Socket.IO real-time delivery, OpenAPI 3.1 docs, Pino structured logging, and Sentry APM—validated by Vitest, Playwright E2E, and k6 load benchmarks.

---

## K. Recommended Implementation Order

The following consolidated sequence resolves all cross-phase dependencies (notably implementing **4.7 LLM Integration Architecture** before AI-dependent subphases in Phases 2 and 4, and **2.3 Skill Taxonomy** before **2.2 Profile Intelligence**) with zero circular dependencies:

| Step | Subphase | Rationale / Unlocks |
| :---: | :--- | :--- |
| 1 | **1.1** Existing Codebase Audit & Tech Debt | Migrates remaining 5 JSON stores to async Mongoose; fixes verified bugs |
| 2 | **1.3** Database Optimization | Establishes compound indexes, `syncIndexes`, and ACID transaction wrapper |
| 3 | **1.2** Authentication & Security Hardening | Rotating refresh tokens, persistent revocation, real binary Cloudinary uploads |
| 4 | **1.4** API Documentation | Documents stabilized Phase 1 contract in OpenAPI 3.1 / Swagger UI |
| 5 | **1.5** Advanced Testing | Sets up `MongoMemoryReplSet` & coverage gates for safe rapid iteration |
| 6 | **1.6** Production Deployment Improvements | Zod env validation, deep readiness probes, and deployment smoke tests |
| 7 | **4.7** LLM Integration Architecture | Shared provider abstraction, Zod structured outputs, quotas & `MockAdapter` |
| 8 | **2.3** Skill Taxonomy & Normalization | Master `Skill` collection & autocomplete required by Profiles, Jobs & Matching |
| 9 | **2.1** AI-Powered Resume Parsing | PDF/DOCX extraction + HITL structured JSON merge (uses 1.2 + 4.7) |
| 10 | **2.2** Candidate Profile Intelligence | Normalizes & deduplicates manual + parsed skills (uses 2.1 + 2.3) |
| 11 | **2.4** Semantic Job Matching | Vector embeddings + 4-factor hybrid scoring (uses 2.2 + 2.3 + 4.7) |
| 12 | **2.5** Personalized Job Recommendation Engine | Two-stage `$vectorSearch` retrieval + re-ranking + feedback loop |
| 13 | **2.6** Skill Gap Analysis | Prerequisite-ordered learning roadmaps (uses 2.3 + 2.4) |
| 14 | **2.7** Recommendation Evaluation | Offline Precision@K/NDCG@K benchmark + online CTR telemetry |
| 15 | **3.1** Advanced Recruitment Pipeline | 8-stage state machine + bulk stage transitions |
| 16 | **3.2** Configurable Hiring Stages | Per-job custom `HiringPipeline` templates |
| 17 | **3.3** Kanban Recruitment Board | Drag-and-drop board with optimistic UI & bulk toolbar |
| 18 | **3.4** Assessment Management | Recruiter assessments, deadlines, submissions & auto-advance |
| 19 | **3.5** Advanced Interview Management | Multi-round `Interview` collection, rubrics, conflict checks & `.ics` |
| 20 | **3.6** Recruitment Automation | Internal domain event bus + automated reminders & job expiration |
| 21 | **3.7** Candidate History & Audit Trail | Unified immutable `ApplicationActivity` timeline with visibility rules |
| 22 | **4.6** AI Job Description Analyzer | Auto-extracts structured mandatory/preferred skills into Job Create form |
| 23 | **4.2** AI Resume Improvement | Job-specific ATS critique & bullet rewrites (reuses 2.1 extracted text) |
| 24 | **4.1** AI Career Assistant | Profile-aware streaming SSE career mentorship chat |
| 25 | **4.3** AI Interview Preparation | Role-specific technical/HR question kits & rubric evaluation |
| 26 | **4.4** AI Mock Interview System | Multi-turn adaptive mock interview simulator & report |
| 27 | **4.5** AI-Assisted Candidate Ranking | Blinded explainable ranking + manual recruiter overrides |
| 28 | **5.1** Redis Integration | Cache-aside layer, distributed rate limiting & fast token revocation |
| 29 | **5.2** Background Job Processing | BullMQ queues for emails, AI parsing/embeddings, reminders & exports |
| 30 | **5.3** Real-Time Notification System | Authenticated Socket.IO + Redis adapter replacing 30s polling |
| 31 | **5.4** Messaging System | Application-scoped real-time Student–Recruiter chat |
| 32 | **5.5** Advanced Search & Filtering | Weighted MongoDB/Atlas Search + `$facet` counts + URL state |
| 33 | **5.6** Advanced Analytics & BI | Aggregation pipelines, hiring funnels, Time-to-Hire & CSV exports |
| 34 | **5.7** Performance Optimization | Compression, immutable static caching, prefetching & virtualization |
| 35 | **6.1** UI/UX Improvements | Error boundaries, global Toast, WCAG 2.1 AA audit & polish |
| 36 | **6.2** Observability | Pino structured JSON logging, `X-Request-Id` & Sentry APM |
| 37 | **6.3** Advanced Testing | Playwright browser E2E, `@axe-core` a11y & k6 load benchmarks |
| 38 | **6.4** CI/CD Improvements | Secret scanning, E2E CI gates & staging -> production promotion |
| 39 | **6.5** Documentation | Architecture/DB/Deployment/Benchmark docs, `CONTRIBUTING.md`, `SECURITY.md` |
| 40 | **6.6** Project Demonstration | Public Render showcase, protected demo accounts, screenshots & video |
| 41 | **6.7** Final Resume Optimization | Verified metrics sheet (`RESUME_METRICS.md`) & system-design interview guide |
