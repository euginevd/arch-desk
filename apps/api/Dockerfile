# The server. Reviews run in the engine's own container (apps/worker). Build from the repo root:
#   docker build -f apps/api/Dockerfile .
# Node runs the TypeScript source as it is, so there's no build step.
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS install
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY packages/engine/package.json packages/engine/
COPY packages/checks/package.json packages/checks/
COPY packages/schemas/package.json packages/schemas/
COPY teams/architecture/package.json teams/architecture/
COPY teams/assurance/package.json teams/assurance/
# The test engine (promptfoo) has optional cloud and file-format extras the review never loads.
RUN npm ci --omit=dev --omit=optional -w apps/api -w packages/engine -w packages/checks -w packages/schemas -w teams/architecture -w teams/assurance

FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=install /repo/node_modules node_modules
COPY package.json ./
COPY packages/engine packages/engine
COPY packages/checks packages/checks
COPY packages/schemas packages/schemas
COPY teams/architecture teams/architecture
COPY teams/assurance teams/assurance
COPY apps/api apps/api
# Where uploaded designs go, owned by the user the server runs as.
RUN mkdir -p /data/files && chown -R node:node /data
WORKDIR /repo/apps/api
USER node
EXPOSE 8100
HEALTHCHECK --interval=10s --timeout=3s CMD ["node", "-e", "fetch('http://127.0.0.1:8100/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/server.ts"]
