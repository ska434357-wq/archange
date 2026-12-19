# Security Specification — Concours+ Firestore Rules

## 1. Data Invariants
1. **Identity Isolation**: A user's `users/{userId}`, `users/{userId}/stats/{statDocId}`, and `users/{userId}/attempts/{attemptId}` are strictly private to `request.auth.uid == userId` with verified email (`request.auth.token.email_verified == true`). No PII (email, phone) is stored in Firestore.
2. **Temporal Integrity**: All `createdAt`, `updatedAt`, and `submittedAt` timestamps MUST equal `request.time`.
3. **Immutability**: `uid` and `createdAt` (or `creatorId`) cannot be altered after creation.
4. **Master Gate on Challenge Entries**: A `ChallengeEntry` at `/challenges/{challengeId}/entries/{entryId}` MUST have `entryId == request.auth.uid`, `uid == request.auth.uid`, `challengeId == challengeId`, and the parent `/challenges/{challengeId}` document MUST exist with `status == 'open'`.
5. **Strict Schema & Bounds**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, string `.size()` bounds, numeric range checks (`0 <= scoreOutOf20 <= 20`), and regex-validated document IDs (`isValidId`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-User Profile Read**: User B calls `get(/users/userA)` -> DENIED.
2. **Cross-User Stats Hijack**: User B calls `set(/users/userA/stats/summary, { uid: 'userA', ... })` -> DENIED.
3. **Ghost Field Injection (Shadow Update)**: User A sends `{ ..., isAdmin: true }` to `/users/userA` -> DENIED by `hasOnly`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` writes to `/challenges/c1` -> DENIED.
5. **Timestamp Forgery**: User A sends `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> DENIED.
6. **ID Poisoning**: User A writes `/challenges/${"a".repeat(300)}` -> DENIED by `isValidId`.
7. **Score Inflation**: User A submits `scoreOutOf20: 25` or `correctCount: 999` to `/challenges/c1/entries/userA` -> DENIED.
8. **Impersonated Entry**: User A writes to `/challenges/c1/entries/userB` with `uid: 'userB'` -> DENIED.
9. **Entry on Closed Challenge**: User A submits an entry when `/challenges/c1` has `status: 'closed'` -> DENIED by parent `get()`.
10. **Non-Creator Closing Challenge**: User B updates `/challenges/c1` to `{ status: 'closed' }` -> DENIED.
11. **Unbounded Bookmark Flood**: User A writes 500 items in `bookmarks` array -> DENIED by `bookmarks.size() <= 200`.
12. **Blanket Challenge Scraping of Closed/Private**: Unauthenticated user lists `/challenges` -> DENIED.
13. **Admin PIN Hash Theft**: Non-admin or unverified user calls `get(/saas_admin/pin_config)` -> DENIED (`isAdmin()` requires `email == 'akericsankara2@gmail.com' && email_verified == true`).
14. **SaaS Code Enumeration**: Non-admin user calls `list(/saas_codes)` -> DENIED (`allow list: if isAdmin()`).
15. **Self-Issued or Un-revoked Subscription**: Non-admin user tries `create(/saas_codes/CP12-FAKE-CODE)` or updates `status: 'revoked'` back to `'active'` or alters `planMonths` -> DENIED.

## 3. Module Cadre A (ASF & Inspecteur du Trésor) Invariants & Attacks
1. **Admin-Only Content Management**: Only verified admins (`isAdmin()`) may create, update, or delete `/modules/{moduleId}`, `/modules/{moduleId}/batches/{batchId}`, and `/modules/{moduleId}/questions/{questionId}`.
2. **Draft Isolation**: Unauthenticated or non-admin users may only `get` or `list` questions/batches where `status == 'published'`; drafts are strictly hidden (`PERMISSION_DENIED`).
3. **Strict 4-Choice / 1-Answer Integrity**: Every `CadreAQuestion` must have `options` with exact keys `['a', 'b', 'c', 'd']`, each non-empty string (`<= 400`), `correctAnswer in ['a', 'b', 'c', 'd']`, `keywords.size() <= 10`, and `explanation.size() >= 3`.
4. **Batch Cap**: Each `ModuleBatch` enforces `1 <= questionCount <= 100`.
5. **Private Progress & Attempt Isolation**: `/users/{userId}/cadre_a_progress/{docId}` and `/users/{userId}/cadre_a_attempts/{attemptId}` are readable/writable solely by `isVerifiedOwner(userId)` with `updatedAt == request.time` / `createdAt == request.time`.
6. **Attack 16 — Non-Admin Question Injection**: Candidate calls `set(/modules/cadre-a-asf-it/questions/q1, ...)` -> DENIED by `isAdmin()`.
7. **Attack 17 — Draft Question Scraping**: Non-admin calls `list(/modules/cadre-a-asf-it/questions)` without `where('status', '==', 'published')` -> DENIED by `resource.data.status == 'published'`.
8. **Attack 18 — Invalid Option Count**: Admin tries creating a question with 3 or 5 options or `correctAnswer: 'e'` -> DENIED by `isValidCadreAQuestion`.
9. **Attack 19 — Oversized Batch Metadata**: Admin tries creating a batch with `questionCount: 500` -> DENIED by `questionCount <= 100`.
10. **Attack 20 — Cross-User Cadre A Attempt Hijack**: User B writes to `/users/userA/cadre_a_attempts/a1` -> DENIED by `isVerifiedOwner(userId)`.

