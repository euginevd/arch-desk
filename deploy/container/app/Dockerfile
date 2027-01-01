# app: the review engine. Build from the repo root:
#   docker build -f deploy/container/app/Dockerfile .
# Node runs the TypeScript source as it is, so there's no build step.

# Installed on the building machine's own chip. Nothing here is compiled, so it runs on any other.
FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS install
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY packages/engine/package.json packages/engine/
COPY packages/checks/package.json packages/checks/
COPY packages/diagrams/package.json packages/diagrams/
COPY packages/schemas/package.json packages/schemas/
COPY packages/architecture/package.json packages/architecture/
COPY packages/assurance/package.json packages/assurance/
COPY packages/portfolio/package.json packages/portfolio/
COPY packages/factory/package.json packages/factory/
COPY evals/package.json evals/
# The test engine (promptfoo) has optional cloud and file-format extras the review never loads.
RUN npm ci --ignore-scripts --omit=dev --omit=optional -w apps/worker -w apps/api -w packages/engine -w packages/checks -w packages/diagrams -w packages/schemas -w packages/architecture -w packages/assurance -w packages/portfolio -w evals
# Types and source maps: nothing reads them here.
RUN find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \) -delete

# Claude Code, only in a demo: it can run on the owner's own Claude plan (docs/testing.md 8).
# A real install's image has an empty folder here.
FROM install AS claude
ARG DEMO=false
RUN mkdir /claude && if [ "$DEMO" = true ]; then npm ci --ignore-scripts --omit=dev -w evals && cp -r node_modules/@anthropic-ai/claude-agent-sdk* /claude/; fi

# No shell, no package manager: Node, the certificates it needs and this app.
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
ENV NODE_ENV=production PATH=/nodejs/bin HOME=/tmp
WORKDIR /repo
COPY --from=install /repo/node_modules node_modules
COPY --from=claude /claude node_modules/@anthropic-ai
COPY package.json ./
COPY packages/engine packages/engine
COPY packages/checks packages/checks
COPY packages/diagrams packages/diagrams
COPY packages/schemas packages/schemas
COPY agents agents
COPY packages/architecture packages/architecture
COPY packages/assurance packages/assurance
COPY packages/portfolio packages/portfolio
COPY packages/factory packages/factory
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
USER 1000:1000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD ["/nodejs/bin/node", "src/health.ts"]
CMD ["src/main.ts"]
