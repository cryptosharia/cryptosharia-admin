# 04 — Implementation (Admin only)

Application revision: `62a8251b1b44c00f746ff666a919f992d8fa2f81` on `fix/cs-p01-operational-hotfix-20261207`, base `c8aa26f`.

CS-001
- `Dockerfile`: `BODY_SIZE_LIMIT=12M`.
- `hooks.server.ts`: anonymous requests stay limited to 512 KiB.
- Limits: cover 4 MiB, editor image 10 MiB, article text ~1 MB, image types only; checked in browser and server.
- A failed save keeps what was typed. Editing no longer resets the form after saving.

CS-005
- Search covers all five roles, active accounts only, and shows the role.
- Grant creation refuses inactive or unknown users (422/404) and duplicates (409; longer periods still allowed). Fails closed if the check cannot run.
- UI: wording, error vs empty states, expired badge.

API, Learning, database schema: unchanged. No migration.
