# The web app: the customer console (/app) and the architect desk (/desk).
# Build from the repo root: docker build -f apps/web/Dockerfile .
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS build
# The same depth as the repo, so the lock file's ../../packages/web-core link resolves.
WORKDIR /web/apps/web
COPY packages/web-core /web/packages/web-core
COPY apps/web/package.json apps/web/package-lock.json apps/web/.npmrc ./
RUN npm ci
COPY apps/web ./
# Only a local image offers the demo accounts on its sign-in pages.
ARG VITE_LOCAL_SIGN_IN=false
ENV VITE_LOCAL_SIGN_IN=$VITE_LOCAL_SIGN_IN
# The project page's address for the "Back to the project page" link; empty means the local one.
ARG VITE_PROJECT_URL=
ENV VITE_PROJECT_URL=$VITE_PROJECT_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31.7-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/apps/web/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD ["wget", "-qO-", "http://127.0.0.1:8080/"]
