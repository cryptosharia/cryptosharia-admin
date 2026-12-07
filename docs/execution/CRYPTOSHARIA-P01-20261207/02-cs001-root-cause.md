# 02 — CS-001 root cause (reproduced and verified)

Admin build of `c8aa26f` (adapter-node 5.5.8, `env('BODY_SIZE_LIMIT','512K')`) against the unmodified API `b79e6fd`:

| Request | Without limit set | Same build, BODY_SIZE_LIMIT=12M |
|---|---|---|
| Small cover | saved | saved |
| 600 KB cover, draft and publish | 413 | saved |
| 700 KB Markdown | 413 | saved |
| 900 KB editor image (`/api/imgbb`) | 413 | uploaded |

The rejecting layer is Admin SvelteKit. Editor image uploads were affected too. The production proxies (Nginx Proxy Manager, edge `20m`) were not exercised; `preflight.sh` reads their limits.

Other limits: cover 4 MiB (API storage), API multipart 32 MiB, API JSON body 1 MiB (Fastify default), edge 20 MB.
