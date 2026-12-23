# The review engine. Build from the repo root:
#   docker build -f apps/worker/Dockerfile .
# Node runs the TypeScript source as it is, so there's no build step.
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS install
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/engine/package.json packages/engine/
COPY packages/checks/package.json packages/checks/
COPY packages/schemas/package.json packages/schemas/
COPY teams/architecture/package.json teams/architecture/
COPY teams/assurance/package.json teams/assurance/
COPY evals/package.json evals/
# The test engine (promptfoo) has optional cloud and file-format extras the review never loads.
RUN npm ci --omit=dev --omit=optional -w apps/worker -w apps/api -w packages/engine -w packages/checks -w packages/schemas -w teams/architecture -w teams/assurance -w evals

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
# The made-up designs a model is tested on, and their rules. check.html, the page a person checks
# them on, stays out.
COPY evals/package.json evals/
COPY evals/src evals/src
COPY evals/rules evals/rules
COPY evals/designs evals/designs
# The queue and the records are the server's modules. Nothing here starts the server.
COPY apps/api apps/api
COPY apps/worker apps/worker
WORKDIR /repo/apps/worker
USER node
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD ["node", "src/health.ts"]
CMD ["node", "src/main.ts"]
