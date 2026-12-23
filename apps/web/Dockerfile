# The web app. Build from the repo root:
#   docker build -f apps/web/Dockerfile .

# Built on the building machine's own chip. What comes out is only files.
FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build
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
# The project page's address for the "Back to the project page" link.
ARG VITE_PROJECT_URL=http://localhost:5172/
ENV VITE_PROJECT_URL=$VITE_PROJECT_URL
RUN npm run build -w apps/web

FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim@sha256:a8cb0f33d51fa107c96fd2bd3a71aaf564ec131e9d2bdf8700944f0ed8b170d7
# Fixes come out for its packages more often than for the image.
USER root
RUN apk upgrade --no-cache
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD ["wget", "-qO-", "http://127.0.0.1:8080/"]
# Straight to nginx. The base image's start script edits its settings, which are read only here.
ENTRYPOINT ["nginx", "-g", "daemon off;"]
