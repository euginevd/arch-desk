# web: the All portals page, the portals and the server behind them. Reviews run in the app container.
# Build from the repo root:
#   docker build -f deploy/container/web/Dockerfile .
# Node runs the TypeScript source as it is, so there's no build step.

# Installed on the building machine's own chip. Nothing here is compiled, so it runs on any other.
FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS install
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY packages/engine/package.json packages/engine/
COPY packages/checks/package.json packages/checks/
COPY packages/diagrams/package.json packages/diagrams/
COPY packages/schemas/package.json packages/schemas/
COPY packages/architecture/package.json packages/architecture/
COPY packages/assurance/package.json packages/assurance/
COPY packages/portfolio/package.json packages/portfolio/
COPY packages/factory/package.json packages/factory/
RUN npm ci --ignore-scripts --omit=dev --omit=optional -w apps/api -w packages/engine -w packages/checks -w packages/diagrams -w packages/schemas -w packages/architecture -w packages/assurance -w packages/portfolio -w packages/factory
# Only the engine runs the go-live tests, so the server goes without the test engine (promptfoo) and
# the hundreds of packages it brings. Types and source maps go too: nothing reads them here.
RUN npm pkg delete dependencies.promptfoo -w packages/assurance \
  && npm prune --ignore-scripts --omit=dev --omit=optional --offline \
  && find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \) -delete \
  && mkdir -p /files

# The portals. What comes out is only files.
FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS portals
WORKDIR /repo
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/diagrams/package.json packages/diagrams/
COPY packages/ui/package.json packages/ui/
# The build tools are the repo's own dev dependencies.
RUN npm ci --include-workspace-root -w apps/web -w packages/diagrams -w packages/ui
COPY packages/diagrams packages/diagrams
COPY packages/ui packages/ui
COPY apps/web apps/web
# The All portals page's address, when it's hosted by itself. Empty: it's in here, at the top.
ARG VITE_PROJECT_URL=
ENV VITE_PROJECT_URL=$VITE_PROJECT_URL
RUN npm run build -w apps/web

# No shell, no package manager: Node, the certificates it needs and this app.
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
ENV NODE_ENV=production PATH=/nodejs/bin HOME=/tmp PAGES_DIR=/pages
WORKDIR /repo
COPY --from=install /repo/node_modules node_modules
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
COPY apps/api apps/api
# The All portals page, and the logo, fonts and styles it shares with the portals.
COPY apps/home/index.html apps/home/styles.css apps/home/app.js /pages/
COPY packages/ui/logo.svg /pages/ui/
COPY packages/ui/fonts /pages/ui/fonts
COPY packages/ui/styles /pages/ui/styles
COPY --from=portals /repo/apps/web/dist /pages/app
# Where uploaded designs go. 1000 is who owned them before this image, so an older install's
# files still open. The rest of the image belongs to root, and the server can't change it.
COPY --from=install --chown=1000:1000 /files /data/files
WORKDIR /repo/apps/api
USER 1000:1000
# 8080 is for people. 8100 is for our own machines: health and metrics.
EXPOSE 8080 8100
HEALTHCHECK --interval=10s --timeout=3s CMD ["/nodejs/bin/node", "-e", "Promise.all(['8100/api/health','8080/'].map(at=>fetch('http://127.0.0.1:'+at))).then(all=>process.exit(all.every(r=>r.ok)?0:1),()=>process.exit(1))"]
CMD ["src/server.ts"]
