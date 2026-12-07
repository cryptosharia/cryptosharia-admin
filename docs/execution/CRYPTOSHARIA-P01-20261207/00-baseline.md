# 00 — Baseline

**Production runtime was NOT re-confirmed.** SSH from this Windows machine was refused (`Permission denied (publickey,password)`). Image tags below come from the 6 December audit and must be re-checked with `preflight.sh` on the MacBook.

| Service | Image (audit) |
|---|---|
| Admin | cryptosharia-admin:prod-5c414e2 |
| API | cryptosharia-api:staging-b79e6fd |
| Learning | cryptosharia-learning:vps-prod-b7b1105 |

Public GET checks, 7 December 2026 (all hosts resolve to the VPS):

| URL | HTTP |
|---|---|
| cryptosharia.id/ | 308 |
| www.cryptosharia.id/ | 200 |
| admin.cryptosharia.id/api/health, /login | 200 |
| admin.cryptosharia.id/api/academy/admin/users/search?q=a (anonymous) | 401 |
| api.cryptosharia.id/, /openapi.json | 200 |
| academy.cryptosharia.id/, profile.cryptosharia.id/ | 200 |
| learning.cryptosharia.id/, media.cryptosharia.id/ | 308 |
| assets.cryptosharia.id/ | TLS certificate verification failed (curl exit 60). Not investigated, not changed. |
