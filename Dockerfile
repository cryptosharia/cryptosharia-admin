FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN ADAPTER=node npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
# Article uploads (see src/lib/upload-limits.ts). Keep below the edge proxy's 20m.
ENV BODY_SIZE_LIMIT=12M
WORKDIR /app
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --chown=node:node server.mjs body-timeout.mjs ./
USER node
EXPOSE 3000
CMD ["node", "server.mjs"]
