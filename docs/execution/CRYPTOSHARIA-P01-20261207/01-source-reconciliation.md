# 01 — Source reconciliation

- Admin: `5c414e2` is an ancestor of `origin/main` (`c8aa26f`); the difference is documentation only. Hotfix branch is based on `c8aa26f`.
- API: image tag matches `b79e6fd` on `feat/vps-migration-20261120` (not `main`). Used unmodified for testing.
- Learning: image tag matches `b7b1105`. Not modified.
- No branch in Admin, API or Learning contained `BODY_SIZE_LIMIT`, and the member-only search had not been changed anywhere. No earlier fix to reuse.

**Gate:** `EXISTING_FIXES_RECONCILED` yes. `BASELINE_RECONCILED` and `SOURCE_PROVENANCE_VERIFIED` **NOT met**: Git commits match the image tags, but the VPS snapshots and image contents were not compared. `preflight.sh` does this; deployment must stop if it reports a difference.
