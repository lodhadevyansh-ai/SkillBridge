# SkillBridge — MongoDB Database Architecture & Optimization Guide

This document defines the production MongoDB Atlas schema design, ESR compound indexing strategy, index synchronization workflow, ACID transaction boundaries, pagination standards, soft-delete/archival policies, and query-plan verification procedures implemented in **Phase 1.3**.

---

## 1. Core Collections & Relationships

| Collection (`Model`) | Primary Key / Unique Keys | Relationships |
| :--- | :--- | :--- |
| **`users`** (`User`) | `id` (unique), `email` (unique) | 1:1 with `StudentProfile` (`userId`) or `RecruiterProfile` (`userId`); 1:N with `RefreshToken`, `Notification`, `AuditLog` |
| **`studentprofiles`** (`StudentProfile`) | `userId` (unique) | Belongs to `User`; stores embedded `education[]`, `experience[]`, `projects[]`, `resumes[]`, `savedJobs[]` |
| **`recruiterprofiles`** (`RecruiterProfile`) | `userId` (unique) | Belongs to `User`; organization metadata for recruiters |
| **`jobs`** (`Job`) | `id` (unique) | Owned by `User` (`recruiterId`); 1:N with `Application` (`jobId`) |
| **`applications`** (`Application`) | `id` (unique), compound unique `{ studentId, jobId }` | Joins `StudentProfile` (`studentId`), `Job` (`jobId`), and `RecruiterProfile` (`recruiterId`) |
| **`notifications`** (`Notification`) | `id` (unique) | Belongs to `User` (`userId`) |
| **`auditlogs`** (`AuditLog`) | `id` (unique) | Records security/admin actions (`actorId`, `targetType`, `targetId`) |
| **`adminsettings`** (`AdminSettings`) | `key` (unique, `'global_settings'`) | Singleton platform governance settings |
| **`emaillogs`** (`EmailLog`) | `id` (unique) | Transactional email delivery logs with 90-day TTL |
| **`refreshtokens`** (`RefreshToken`) | `id` (unique), `tokenHash` (unique) | Rotating refresh sessions with token-family tracking and TTL on `expiresAt` |
| **`revokedtokens`** (`RevokedToken`) | `jti` (unique) | Persistently revoked access JWT identifiers with TTL on `expiresAt` |

---

## 2. Compound Indexes & ESR Query Mapping

Indexes follow MongoDB's **Equality → Sort → Range (ESR)** rule to avoid in-memory sorts and `COLLSCAN` operations:

| Collection | Compound / Key Index | Supported Query Pattern |
| :--- | :--- | :--- |
| **`Job`** | `{ status: 1, type: 1, arrangement: 1, minSalary: -1, createdAt: -1 }` | Student job discovery filtering by status, type, arrangement, minimum salary, and newest-first sort |
| **`Job`** | `{ skills: 1, status: 1 }` | Active jobs matching required skill keywords |
| **`Job`** | `{ recruiterId: 1, createdAt: -1 }` | Recruiter's own job listings ordered newest-first |
| **`Job`** | `{ isArchived: 1, status: 1, createdAt: -1 }` | Public non-archived active job catalog |
| **`Job`** | `{ status: 1, recruiterId: 1 }`, `{ company: 1, status: 1 }` | Recruiter active-role counts & company job lookups (preserved) |
| **`Application`** | `{ studentId: 1, jobId: 1 }` (**unique**) | Prevents duplicate student applications under concurrent requests |
| **`Application`** | `{ jobId: 1, status: 1, appliedAt: -1 }` | Recruiter candidate pipeline filtered by job and stage, sorted by application date |
| **`Application`** | `{ studentId: 1, appliedAt: -1 }` | Student "My Applications" list sorted newest-first |
| **`Application`** | `{ recruiterId: 1, status: 1 }` | Recruiter dashboard stage counts (preserved) |
| **`AuditLog`** | `{ targetType: 1, targetId: 1, timestamp: -1 }` | Resource-scoped audit history sorted newest-first |
| **`AuditLog`** | `{ action: 1, timestamp: -1 }` | Security/admin filtering by action type over time |
| **`AuditLog`** | `{ actorId: 1, timestamp: -1 }`, `{ timestamp: -1 }` | Actor-scoped and global recent audit logs (preserved) |
| **`User`** | `{ role: 1, status: 1, createdAt: -1 }` | Admin user management filtered by role/status sorted newest-first |
| **`Notification`** | `{ userId: 1, read: 1 }`, `{ userId: 1, createdAt: -1 }` | Unread badge count & paginated user inbox (preserved) |
| **`EmailLog`** | `{ idempotencyKey: 1, createdAt: -1 }`, TTL `{ createdAt: 1 }` (90d) | Duplicate suppression & automatic log retention |
| **`RefreshToken`** | `{ userId: 1, familyId: 1 }`, `{ userId: 1, isRevoked: 1, expiresAt: 1 }`, TTL `{ expiresAt: 1 }` (0s) | Family revocation on reuse, active session listing, auto-cleanup |
| **`RevokedToken`** | `{ jti: 1 }` (unique), TTL `{ expiresAt: 1 }` (0s) | Persistent access-token revocation with auto-cleanup |

---

## 3. Production Index Synchronization (`npm run db:indexes`)

Because `server/src/config/database.js` sets `autoIndex: !isProduction` to avoid blocking production traffic on startup, indexes must be synchronized explicitly during controlled deployment windows:

```bash
# 1. Inspect index diffs safely without mutating MongoDB (recommended first step)
cd server
node src/scripts/syncIndexes.js --dry-run

# 2. Apply schema indexes idempotently across all 11 registered models
npm run db:indexes
```

**Safety Rules:**
- `Model.syncIndexes()` drops indexes that exist in MongoDB but are **not** declared in the Mongoose schema. Always run `--dry-run` first in production and confirm no externally created Atlas indexes (e.g., Atlas Search / Vector Search indexes managed in Atlas UI) are affected.
- The script never modifies or deletes application documents, closes the MongoDB connection cleanly, and exits with a non-zero exit code on conflict or failure.

---

## 4. MongoDB ACID Transactions (`server/src/utils/withTransaction.js`)

Multi-document write workflows use `mongoose.startSession()` + `session.withTransaction()`:

1. **Apply to Job (`studentStore.applyToJob`):** Atomically verifies job eligibility (not archived/closed), creates the `Application` document (protected by unique `{ studentId, jobId }`), increments `Job.applicantsCount`, and creates both student and recruiter `Notification` documents. Any failure rolls back all writes.
2. **Withdraw Application (`studentStore.withdrawApplication`):** Atomically transitions `Application.status` to `withdrawn`, appends timeline history, and decrements `Job.applicantsCount` (plus `shortlistedCount` if previously shortlisted, floored at `0`).
3. **Update Candidate Stage (`recruiterStore.updateCandidateStage`):** Atomically updates `Application.status` + `timeline`, adjusts `Job.shortlistedCount` strictly on transitions into or out of `shortlisted` (preventing duplicate counter drift on repeated identical stage submissions), and creates the candidate notification.
4. **Permanent Account Deletion (`auth.controller.js:deleteAccount`):** Atomically cleans up `StudentProfile`/`RecruiterProfile`, `Notification`, revokes all `RefreshToken` sessions, archives recruiter jobs + withdraws open applications to preserve historical references, and deletes the `User` record.

### MongoDB Atlas vs. Local Standalone MongoDB
- **MongoDB Atlas (M0+ Replica Set):** Full multi-document ACID transactions are supported natively and used automatically.
- **Standalone Local `mongod` (non-replica-set):** `withTransaction.js` explicitly detects MongoDB error code `20` (`IllegalOperation` / `"Transaction numbers are only allowed on a replica set member or mongos"`). It logs a warning and never claims ACID guarantees; callers requiring strict atomicity can pass `{ allowStandaloneFallback: false }` to receive HTTP `503 TRANSACTIONS_UNSUPPORTED` rather than executing partial writes.

---

## 5. Query Optimization & Pagination Standards

- **Read-Only `.lean()` & Explicit `.select()`:** List endpoints (`jobStore`, `studentStore`, `recruiterStore`, `adminStore`, `notificationStore`) use `.lean()` and explicit `.select()` projections to omit Mongoose hydration overhead, `__v`, password hashes, and token hashes.
- **Consistent Pagination (`server/src/utils/pagination.js`):**
  - Default `page = 1`, `limit = 10` (or `6` for job cards, `20` for notifications, `25` for audit logs).
  - Hard ceiling: **`MAX_LIMIT = 50`**, `MAX_PAGE = 10000`.
  - Negative, zero, or non-numeric values normalize safely to defaults.
  - Consistent metadata envelope: `{ page, limit, total, totalPages, hasPrev, hasNext, startIndex, endIndex }`.

---

## 6. Soft-Delete & Archival Policy

| Entity | Policy | Behavior |
| :--- | :--- | :--- |
| **Jobs with Existing Applications** | **Soft-Archive** (`isArchived: true`, `deletedAt: Date`, `status: 'Closed'`) | Excluded from public job listings (`GET /api/jobs`) and blocked from accepting new applications (`400 JOB_NOT_ACCEPTING_APPLICATIONS`), while preserving historical candidate application references and admin audit visibility. |
| **Jobs with Zero Applications** | **Hard-Delete** | Permanently removed cleanly when deleted by owning recruiter. |
| **Closed / Deleted User Accounts** | **Delete PII + Revoke Sessions** | Deletes `User`, `StudentProfile`/`RecruiterProfile`, `Notification`, and personal Cloudinary assets; revokes all `RefreshToken` sessions and current access JWT `jti`. Soft-archived/deleted users (`isArchived: true` or `deletedAt != null`) are rejected at `login()` and `auth.middleware.js` (`401`). |

---

## 7. Query Plan Inspection (`explain("executionStats")`) & Database Tests

Core queries are verified programmatically via `explain('executionStats')` against a real in-memory MongoDB replica set (`MongoMemoryReplSet`) in `server/tests/phase1_3.test.js`:

```bash
cd server
# Run Phase 1.3 database optimization, transaction rollback, archival & explain() IXSCAN tests
npx vitest run tests/phase1_3.test.js

# Run complete backend regression & Vitest suite
npm test
```


---

## MongoDB Atlas Vector Search (`job_embedding_idx` — Phase 2.4)

> **Status:** Documented for MongoDB Atlas deployment (**not yet deployed** on local/CI MongoDB instances). Single-job matching (`GET /api/jobs/:id/skill-match`) uses direct stored-vector cosine similarity and works identically on local MongoDB, `MongoMemoryReplSet`, and Atlas.

When deploying to MongoDB Atlas (required for Phase 2.5 multi-job `$vectorSearch` retrieval), create a Vector Search index named **`job_embedding_idx`** on the `jobs` collection matching your configured embedding model dimensions (`1536` for OpenAI `text-embedding-3-small`, or `768` for Gemini `text-embedding-004`):

```json
{
  "name": "job_embedding_idx",
  "type": "vectorSearch",
  "definition": {
    "fields": [
      {
        "type": "vector",
        "path": "jobEmbedding",
        "numDimensions": 1536,
        "similarity": "cosine"
      },
      {
        "type": "filter",
        "path": "status"
      },
      {
        "type": "filter",
        "path": "arrangement"
      },
      {
        "type": "filter",
        "path": "type"
      }
    ]
  }
}
```
