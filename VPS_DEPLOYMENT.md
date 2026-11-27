# VPS staging deployment

Build locally on the VPS from the reviewed commit: `docker build -t cryptosharia-admin:staging-$(git rev-parse --short HEAD) .`. Replace the image tag in `compose.staging.yml` with that SHA tag before deploying through Portainer. Create the external `cryptosharia_proxy` network separately. Nginx Proxy Manager proxies to `cryptosharia-admin-staging:3000`; no host port is published. Configure HTTPS and set the exact public `ORIGIN`.

Provide runtime environment names `ORIGIN`, `PUBLIC_CS_API_URL`, and `CS_API_KEY` in a protected `.env.staging`/Portainer environment. `PUBLIC_CS_API_URL` is public and exposed to clients; never put secrets in PUBLIC variables. Compose interpolation requires `ORIGIN` and `PUBLIC_CS_API_URL` in the shell or Compose project environment as well as the runtime env file. Do not commit environment files. Health is a process liveness check, not a dependency readiness check.

This application depends on the CryptoSharia API and its asset service, including assets whose provider is Vercel Blob. It does not directly initialize Firebase or Supabase. API and asset/data migration must be completed and verified separately before Vercel can be retired. The default build retains adapter-auto for Vercel; `ADAPTER=node npm run build` selects Node.
