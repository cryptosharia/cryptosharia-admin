# 05 — Test results

Isolated stack on Windows: PostgreSQL 17 (production: 18), Node 25 (image: 22), API `b79e6fd` with local asset storage; mail, ImgBB and market data faked; synthetic users only.

| Suite | Result |
|---|---|
| P01 end-to-end (HTTP + Chromium desktop/mobile), `evidence/e2e.txt` | 44 pass, 0 fail |
| Admin unit tests | 52 pass, 0 fail |
| svelte-check | 0 errors, 0 warnings |
| Admin build (adapter-node) | pass |
| Security serialization, `--preview` | 20 pass, 0 fail (baseline: same) |
| Security serialization, dev mode | FAILS on this change and on unchanged `c8aa26f` (13 pass each, then a UI timeout at different steps) |
| API academy tests | 77 pass, 0 fail |
| API all unit tests | 191 pass, 1 fail: symlink test needs a Windows privilege (EPERM). The one other file that failed to load is in the academy run above, where it passes |
| ESLint on changed files | 21 errors (the same files on baseline: 22); pre-existing, lint is not clean |

Upload memory (Admin process peak, Windows): idle 161 MB; 5 x 9.9 MiB concurrent 265 MB; 10 x 336 MB; 20 x 444 MB.

**Not run:** Docker image build and container checks (Docker Desktop would not start), restored-production-database rehearsal, Learning tests (unchanged), Admin smoke/Neon/curriculum QA scripts, real ImgBB upload, the production proxy chain.

Note: new articles require a cover image even as draft (existing rule), so "text-only" was tested with a minimal cover and on edit.
