# Security Specification — CuanChill Firestore Rules

## 1. Data Invariants
- Every document lives under `/users/{userId}/...` and MUST satisfy `ownerId == request.auth.uid == userId`.
- All write operations require `request.auth != null` and `request.auth.token.email_verified == true`.
- Document IDs (`userId`, `profileId`, `transactionId`, `budgetId`, `goalId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
- No shadow/unexpected fields are accepted on `create` (`hasAll` + `hasOnly`).
- `update` operations allowlist mutated keys via `affectedKeys().hasOnly(...)` and run the full entity validator.
- `ownerId` and `createdAt` are immutable on update; `createdAt` and `updatedAt` must equal `request.time`.
- All strings have explicit `.size()` bounds; all monetary numbers are strictly typed and bounded.
- `allow list` enforces `isOwner(userId) && resource.data.ownerId == request.auth.uid` on the server (never delegated to client).

## 2. The Dirty Dozen Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/users/u1/transactions/tx1`.
2. **Cross-user read** where `auth.uid == 'u2'` reads `/users/u1/transactions/tx1`.
3. **Owner spoofing on create** where `auth.uid == 'u1'` writes `ownerId: 'u2'` under `/users/u1/transactions/tx1`.
4. **Unverified email write** where `email_verified: false` attempts to create a transaction.
5. **Shadow field injection** adding `isAdmin: true` to a transaction create payload.
6. **Value poisoning** updating `amount` to `-5000` or string `"1000"` on a transaction.
7. **Oversized string DoS** sending a `notes` string of 1000 chars (max 500) or `itemsSummary` of 900 chars (max 600).
8. **ID poisoning** creating a doc at `/users/u1/transactions/bad$id with spaces`.
9. **Immutable field tampering** modifying `createdAt` or `ownerId` during transaction update.
10. **Client-forged timestamp** sending `createdAt` as a client `Date` instead of `serverTimestamp()` (`request.time`).
11. **Invalid enum category** writing `category: "CryptoScam"` to `/users/u1/budgets/b1`.
12. **Cross-user list query** where `auth.uid == 'u2'` runs `list` on `/users/u1/transactions`.
