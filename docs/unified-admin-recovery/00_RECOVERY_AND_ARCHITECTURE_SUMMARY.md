# CryptoSharia Unified Admin — Production Recovery & Architecture Summary

## 1. Root Cause Analysis (Confirmed)

- **Symptom:** `https://admin.cryptosharia.id/dashboard` rendered the legacy Admin sidebar (`Dashboard`, `Posts`, `Tokens`, `Tags`, `Tim Kami`, `Users`, `Messages`, `Panduan`) without Academy CMS (`Ringkasan Academy`, `Kurikulum & Editor`, `Editorial & Review`, `Scope Akses`, `Hak Akses Siswa`) or `Pengaturan`.
- **Confirmed Root Cause:** During the VPS migration on 2026-11-20, branch `feat/vps-migration-20261120` (`038936d`) in `cryptosharia-admin` was branched off `origin/dev` (`d4891c1`, GitHub's default branch) instead of `origin/main` (`34ff297`, where the Unified Admin + Academy CMS + Website Settings + Password Auth implementation resides).
- **Production Topology:**
  - `cryptosharia-npm` (Nginx Proxy Manager) -> `cryptosharia-production-candidate-edge-1` (`nginx:stable-alpine`) -> `admin:3000` (`cryptosharia-production-candidate-admin-1`)
  - Compose project: `/home/deploy/apps/cryptosharia-production-candidate/compose.yml`
  - Previous image: `cryptosharia-admin:staging-038936d`
  - New image: `cryptosharia-admin:prod-5c414e2`

## 2. Branch Reconciliation

- Verified via `git diff d4891c1 93f069a` that all production code changes in the single `dev`-only commit (`d4891c1`: `fix(admin): prevent auth credentials in browser load data`) were already superseded/included in `origin/main` commit `93f069a` (`fix(admin): protect auth data and token mutation actions`).
- Created release branch `fix/unified-admin-production-recovery` from `origin/main` (`34ff297`).
- Applied VPS Node/Docker deployment support (`@sveltejs/adapter-node@^5.5.8`, `Dockerfile`, `.dockerignore`, `compose.staging.yml`, `VPS_DEPLOYMENT.md`, `svelte.config.js`, `/api/health` endpoint & hook bypass).
- Added defense-in-depth `await parent();` to all 6 Academy child `+page.server.ts` loaders (`overview`, `courses`, `content/[id]`, `editorial`, `scopes`, `grants`) so unpermitted roles abort before triggering backend API fetches.
- Release commit: `5c414e2`.

## 3. Architecture & Database Verification

- Admin (`admin.cryptosharia.id`), Academy (`academy.cryptosharia.id`), and API (`api.cryptosharia.id`) share the authoritative PostgreSQL database (`cryptosharia-production-candidate-postgres-1`).
- No database migration was required. Production database already contains `academy_content` (249 published, 115 draft, 1 archived), `academy_scopes` (24 active scopes), `academy_grants` (3 active grants), `academy_lesson_media`, `academy_progress`, `academy_completions`, and `website_settings` (`academy_visibility`, version 1, all flags `true`).

## 4. Test & Review Evidence

- `npm run check` (`svelte-check`): **0 errors, 0 warnings** (`UNIT_TESTED`)
- `npm run test:unit`: **47/47 passed** (`UNIT_TESTED`)
- `ADAPTER=node npm run build`: **Succeeded** (`PRODUCTION_BUILD_VERIFIED`)
- `cryptosharia-api` `npm run test:unit -- src/modules/academy`: **38/38 passed** across 4 unit suites; 1 integration suite (`academy-package4-integration.spec.ts`) skipped/failed due to no local `DATABASE_URL` (`UNIT_TESTED`).
- `npm run test:security` (Playwright): **Not executed** (requires `P01_PLAYWRIGHT_MODULE`).
- `npm run lint`: Pre-existing formatting/ESLint warnings across `origin/main` (0 errors in newly added/modified files).
- Independent Security Review: **0 P0/P1 blockers**; P2 loader concurrency finding fixed in `5c414e2`.

## 5. Deployment & Rollback Runbook

- **Deploy:**
  1. Build image on VPS from verified commit: `docker build -t cryptosharia-admin:prod-5c414e2 .`
  2. Update `image:` for `admin` in `/home/deploy/apps/cryptosharia-production-candidate/compose.yml`.
  3. Recreate only `admin`: `docker compose up -d --no-deps admin`.
  4. Verify via `./healthcheck.sh` and `https://admin.cryptosharia.id/api/health`.
- **Rollback:**
  1. Restore backup: `cp ~/apps/cryptosharia-production-candidate/compose.yml.bak-20261127 ~/apps/cryptosharia-production-candidate/compose.yml`
  2. Recreate container: `docker compose up -d --no-deps admin` (reverts to `cryptosharia-admin:staging-038936d`, which remains preserved on the VPS).
