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
