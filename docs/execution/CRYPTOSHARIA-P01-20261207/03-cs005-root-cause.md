# 03 — CS-005 root cause (reproduced and verified)

`/api/academy/admin/users/search` sent `roles: ['member']`, so admin and super admin accounts returned an empty list. Reproduced with synthetic accounts.

- The API grant endpoint and entitlement check ignore role. A manual UUID grant to an admin already worked through the API. The filter was a UI limitation, not an enforced policy.
- Also found: search returned inactive members, and `POST grants` to an inactive account returned 201.
- Also found: search failures were shown as "no results".
- Learner media access is enforced in the API per user and scope. It was correct and is unchanged.
