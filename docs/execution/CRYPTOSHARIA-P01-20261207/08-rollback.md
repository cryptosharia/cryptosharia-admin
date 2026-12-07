# 08 — Rollback

Keep `cryptosharia-admin:prod-5c414e2` (do not prune). Restore the compose backup (image tag back to `prod-5c414e2`), then:

```sh
docker compose up -d --no-deps <admin-service>
```

No schema or data change, so posts and grants created after release remain valid under the old image. Rolling back brings back the 413 and the member-only search.

Readiness: procedure prepared, **not rehearsed**; presence of the old image on the VPS is checked by `preflight.sh`.

Roll back immediately on: login failure, article save failure, access to lesson media without a grant, or unexpected posts/grants.
