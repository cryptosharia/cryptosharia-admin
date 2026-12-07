# 06 — Security review

Self-review by the implementer; no separate reviewer.

| Question | Finding |
|---|---|
| Non-admin enumerate users? | No: 401/403 in Admin, 403 in API |
| Member self-grant? | No: 403 |
| Admin bypass scope restrictions? | No: other scope denied; no access without a grant |
| Revoked grant still reads media? | No |
| Oversized request exhausts memory? | Bounded to 12M, anonymous 512 KiB. 20 concurrent max uploads reached 444 MB; check the container memory limit (staging compose: 512m) |
| Duplicate articles on retry? | No: slug is unique; concurrent submit created one |
| Failed upload leaves partial post? | No post. **Existing gap:** if the cover uploads and post creation then fails, the asset is orphaned |
| Content lost? | Not on validation, 413 or server errors. **Existing gap:** an expired session on a small save redirects to login and loses input |
| Private information exposed? | Search returns id, name, email, role, avatar to users who already hold `users.read` |
| Other services affected? | No |

Decided (2026-12-07, by the requester): an `academy.manage` holder **may** grant learning access to themselves. No code change. This was already possible by UUID; search now makes it easier. Access still requires an explicit grant.

Open items (not changed):
1. Inactive-user and duplicate checks live in the Admin server only. A direct API call by an admin bypasses them; two simultaneous requests can still both create a grant.
2. SVG covers are still accepted, as before.
