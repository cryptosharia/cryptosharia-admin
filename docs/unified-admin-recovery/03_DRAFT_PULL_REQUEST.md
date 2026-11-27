# Restore Unified Admin on the VPS

## Root cause and implementation

The VPS migration branched from GitHub's default `dev` instead of `main`, which contained the Unified Admin Academy and settings features. This branch starts at `main` and adds Node/Docker deployment support, a health endpoint, and Academy child-loader authorization barriers. The release code commit is `5c414e2ad9764819a498a5dc6840c0b918376ffb`; subsequent commits contain documentation only.

## Production evidence and limits

The recovery record reports `cryptosharia-admin:prod-5c414e2` in production, successful health/login and unauthenticated authorization checks, and no database migration. Authenticated owner UAT is pending. This closeout could not independently inspect the live image or verify its digest/source linkage because SSH timed out. Preserve the release commit and the prior image and Compose backup.

## Validation and security

Prior release evidence: Svelte check 0 errors/warnings, 47 admin unit tests passed, Node build passed. Closeout: local mocked Playwright serialization suite passed; isolated PostgreSQL Academy API suites passed 77 tests, and a temporary expiry/future-start extension passed 40. These tests do not prove production API version, hosted session persistence, proxy trust, or browser UAT. See `02_CLOSEOUT_VERIFICATION.md` for role coverage and residual refresh-token, invalid limit and proxy-address findings.

## Rollback

Only if needed and authorized, restore `/home/deploy/apps/cryptosharia-production-candidate/compose.yml.bak-20261127` to the Compose file and recreate only `admin` with `docker compose up -d --no-deps admin` from that project directory. Verify the previous `cryptosharia-admin:staging-038936d` image and backup exist first, then verify health and user-facing behavior. Keep both artifacts intact until rollback is no longer required.

## Release gate

Do not merge or deploy without normal review and explicit revision selection. Historical Vercel Preview deployments make the effects of a branch push uncertain until the owning team confirms its current Git integration settings.
