# The project page (desk.arcvault.com.au): static files only. Build from the repo root:
#   docker build -f apps/home/Dockerfile .
FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim@sha256:a8cb0f33d51fa107c96fd2bd3a71aaf564ec131e9d2bdf8700944f0ed8b170d7
# Fixes come out for its packages more often than for the image.
USER root
RUN apk upgrade --no-cache
COPY apps/home/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/home/index.html apps/home/styles.css apps/home/app.js /usr/share/nginx/html/
COPY apps/home/img /usr/share/nginx/html/img
COPY apps/home/media /usr/share/nginx/html/media
# The logo, fonts and styles it shares with the web app.
COPY packages/ui/logo.svg /usr/share/nginx/html/ui/
COPY packages/ui/fonts /usr/share/nginx/html/ui/fonts
COPY packages/ui/styles /usr/share/nginx/html/ui/styles
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD ["wget", "-qO-", "http://127.0.0.1:8080/"]
# Straight to nginx. The base image's start script edits its settings, which are read only here.
ENTRYPOINT ["nginx", "-g", "daemon off;"]
