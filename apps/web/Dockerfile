# The web app.
# Build from the repo root: docker build -f apps/web/Dockerfile .
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS build
WORKDIR /repo
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/ui/package.json packages/ui/
# The build tools are the repo's own dev dependencies.
RUN npm ci --include-workspace-root -w apps/web -w packages/ui
COPY packages/ui packages/ui
COPY apps/web apps/web
# Only a demo's image, or a local one, offers the demo accounts on its sign-in page.
ARG VITE_DEMO=false
ENV VITE_DEMO=$VITE_DEMO
ARG VITE_LOCAL_SIGN_IN=false
ENV VITE_LOCAL_SIGN_IN=$VITE_LOCAL_SIGN_IN
# The project page's address for the "Back to the project page" link; empty means the local one.
ARG VITE_PROJECT_URL=
ENV VITE_PROJECT_URL=$VITE_PROJECT_URL
RUN npm run build -w apps/web

FROM nginxinc/nginx-unprivileged:1.31.7-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD ["wget", "-qO-", "http://127.0.0.1:8080/"]
