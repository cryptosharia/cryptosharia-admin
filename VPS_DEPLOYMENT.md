# VPS staging deployment

Build locally on the VPS from the reviewed commit: `docker build -t cryptosharia-admin:staging-$(git rev-parse --short HEAD) .`. Replace the image tag in `compose.staging.yml` with that SHA tag before deploying through Portainer. Create the external `cryptosharia_proxy` network separately. Nginx Proxy Manager proxies to `cryptosharia-admin-staging:3000`; no host port is published. Configure HTTPS and set the exact public `ORIGIN`.

Provide runtime environment names `ORIGIN`, `PUBLIC_CS_API_URL`, and `CS_API_KEY` in a protected `.env.staging`/Portainer environment. `PUBLIC_CS_API_URL` is public and exposed to clients; never put secrets in PUBLIC variables. Compose interpolation requires `ORIGIN` and `PUBLIC_CS_API_URL` in the shell or Compose project environment as well as the runtime env file. Do not commit environment files. Health is a process liveness check, not a dependency readiness check.

This application depends on the CryptoSharia API and its asset service, including assets whose provider is Vercel Blob. It does not directly initialize Firebase or Supabase. API and asset/data migration must be completed and verified separately before Vercel can be retired. The default build retains adapter-auto for Vercel; `ADAPTER=node npm run build` selects Node.


## Production revision selection

GitHub's default branch is `dev`; a bare clone or pull is not a release selection. An operator must select the full SHA approved in the release PR, fetch it explicitly, check it out detached in a clean deployment checkout, and verify `git rev-parse HEAD` equals the approved SHA before building. For example, after the release branch is available on GitHub:

```sh
git fetch origin fix/unified-admin-production-recovery
APPROVED_REVISION=5c414e2ad9764819a498a5dc6840c0b918376ffb
git cat-file -e "$APPROVED_REVISION^{commit}"
git checkout --detach "$APPROVED_REVISION"
test "$(git rev-parse HEAD)" = "$APPROVED_REVISION"
test -z "$(git status --porcelain)"
docker build --label "org.opencontainers.image.revision=$APPROVED_REVISION" -t "cryptosharia-admin:prod-${APPROVED_REVISION}" .
```

This is a build procedure, not authorization to deploy. Confirm the SHA and image ID in the change record, preserve the existing image and Compose backup, and follow the approved deployment and rollback runbook. Image labels document the build input but do not independently prove image provenance. Never run `git pull` without an explicit approved revision on the deployment checkout. The currently running `prod-5c414e2` predates this label procedure.
