# 07 — Release plan (MacBook). Requires explicit approval; nothing was deployed.

1. Verify and import the bundle, in a clean clone of cryptosharia-admin:
   ```sh
   git bundle verify cryptosharia-admin-p01.bundle
   git fetch cryptosharia-admin-p01.bundle fix/cs-p01-operational-hotfix-20261207:fix/cs-p01-operational-hotfix-20261207
   ```
2. Run `sh preflight.sh` (read-only). Stop if the running images differ from 00-baseline, the snapshot differs from `5c414e2`, or a proxy limit is below 12 MB.
3. Confirm a current database backup and that it restores. No schema change is involved.
4. Build on the VPS from an exported source tree in a NEW directory (do not touch existing snapshots):
   ```sh
   REV=62a8251b1b44c00f746ff666a919f992d8fa2f81
   git archive --format=tar $REV | ssh deploy@177.202.249.19 "mkdir /home/deploy/apps/cryptosharia-vps-sources/admin-p01 && tar -x -C /home/deploy/apps/cryptosharia-vps-sources/admin-p01"
   ssh deploy@177.202.249.19 "docker build --label org.opencontainers.image.revision=$REV -t cryptosharia-admin:prod-p01-62a8251 /home/deploy/apps/cryptosharia-vps-sources/admin-p01"
   ```
5. Back up the compose file, change only the Admin image tag, make sure compose does not set a different `BODY_SIZE_LIMIT`, then `docker compose up -d --no-deps <admin-service>`.

Impact: Admin restarts (a few seconds of unavailability). API, Learning, PostgreSQL, Redis, proxies untouched.

Faster interim option for CS-001 only: add `BODY_SIZE_LIMIT=12M` to the Admin service environment on the current image and recreate Admin. Verified locally with the old code; it lacks the anonymous 512 KiB cap.
