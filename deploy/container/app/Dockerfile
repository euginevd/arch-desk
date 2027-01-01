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
RUN npm ci --ignore-scripts --omit=dev --omit=optional -w apps/worker -w apps/api -w packages/engine -w packages/checks -w packages/diagrams -w packages/schemas -w packages/architecture -w packages/assurance -w packages/portfolio -w packages/factory -w evals
# Types and source maps: nothing reads them here.
RUN find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \) -delete

# Claude Code, only in a demo: it can run on the owner's own Claude plan (docs/testing.md 8).
# A real install's image has an empty folder here.
FROM install AS claude
ARG DEMO=false
RUN mkdir /claude && if [ "$DEMO" = true ]; then npm ci --ignore-scripts --omit=dev -w evals && cp -r node_modules/@anthropic-ai/claude-agent-sdk* /claude/; fi

# Software Factory's tools (docs/software-factory.md): Git, a secret scanner and a scanner for packages
# and infrastructure. Each scanner is one file from its own image, pinned by what's in it.
FROM ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f AS secret-scanner
FROM ghcr.io/aquasecurity/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb AS package-scanner

# The list of known problems, as it was on the day of the build. The scanner never fetches another
# one while it runs. It's the same on every chip.
FROM --platform=$BUILDPLATFORM ghcr.io/aquasecurity/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb AS known-problems
# Another value fetches the list again. npm start gives the month.
ARG KNOWN_PROBLEMS_ON=
RUN echo "Known problems: $KNOWN_PROBLEMS_ON" && trivy image --download-db-only --no-progress --cache-dir /scanner/trivy && chmod -R a+rX /scanner

# Git and the two libraries it needs, unpacked for the chip this image is for. Nothing here runs on
# it. They're the newest Debian has, and each leaves its name and version for an image scanner to read.
FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS git
ARG TARGETARCH
WORKDIR /packages
RUN dpkg --add-architecture "$TARGETARCH" && apt-get update && apt-get download "git:$TARGETARCH" "libpcre2-8-0:$TARGETARCH" "zlib1g:$TARGETARCH" \
  && mkdir -p /git/usr/bin /git/usr/lib /git/var/lib/dpkg/status.d \
  && for each in *.deb; do dpkg-deb -x "$each" /unpacked && dpkg-deb -f "$each" > "/git/var/lib/dpkg/status.d/$(dpkg-deb -f "$each" Package)"; done \
  && cp /unpacked/usr/bin/git /git/usr/bin/ \
  && for each in /unpacked/usr/lib/*-linux-gnu*; do mkdir -p "/git/usr/lib/$(basename "$each")" && cp -a "$each"/libpcre2-8.so* "$each"/libz.so* "/git/usr/lib/$(basename "$each")/"; done
# Where the apps it builds are kept. A new volume here starts with this owner.
RUN mkdir -p /data/factory && chown -R 1000:1000 /data/factory

# No shell, no package manager: Node, the certificates it needs, this app and the tools above.
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
ENV NODE_ENV=production PATH=/nodejs/bin:/usr/local/bin:/usr/bin HOME=/tmp XDG_CACHE_HOME=/scanner
COPY --from=secret-scanner /usr/bin/gitleaks /usr/local/bin/gitleaks
COPY --from=package-scanner /usr/local/bin/trivy /usr/local/bin/trivy
COPY --from=known-problems /scanner /scanner
COPY --from=git /git/ /
COPY --from=git --chown=1000:1000 /data/factory /data/factory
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
