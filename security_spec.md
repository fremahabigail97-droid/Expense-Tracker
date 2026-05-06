# Security Specification for ZenSpend

## 1. Data Invariants
- An expense must always belong to the authenticated user who created it (`userId` matches `request.auth.uid`).
- A budget document must only be accessible and modifiable by the user who owns the parent user document.
- Amounts must be positive numbers.
- Dates must be in YYYY-MM-DD format.
- CATEGORY and PAYMENT_METHOD must be from the allowed sets.

## 2. The "Dirty Dozen" Payloads (Blocked)

1. **Identity Spoofing**: Attempt to create an expense for another user.
   `{ "id": "exp1", "userId": "victim_uid", "amount": 10, ... }`
2. **Budget Hijacking**: Attempt to update another user's budget document.
   `PATCH /users/victim_uid/budget/config { "monthlyLimit": 1 }`
3. **Ghost Field Injection**: Adding an `isVerified` field to an expense.
   `{ "id": "exp1", "isVerified": true, ... }`
4. **Invalid Amount Type**: Setting amount to a string.
   `{ "amount": "100", ... }`
5. **Negative Spend**: Setting amount to -500.
   `{ "amount": -500, ... }`
6. **Path Poisoning**: Injecting a 1MB string as an expense ID.
   `PUT /users/uid/expenses/[1MB_STRING]`
7. **Bypassing Terminal States**: (If applicable, e.g. locked transactions).
8. **PII Leak**: Querying for all user budgets without a per-user filter.
9. **Timestamp Spoofing**: Providing a future `createdAt` from the client.
10. **Category Poisoning**: Using a category like "Hacker Fees".
11. **Mass Overwrite**: Attempting to delete the entire users collection.
12. **Unauthenticated Write**: Trying to add an expense without being logged in.

## 3. Test Runner (Draft)
The `firestore.rules.test.ts` would verify these constraints using the Firebase Emulator Suite.
