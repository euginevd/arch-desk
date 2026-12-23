# The project page by itself: static files only, for hosting it apart from the portals. The web
# container serves it too, so an install doesn't need this. Build from the repo root:
#   docker build -f apps/home/Dockerfile --build-arg PORTALS=https://desk.example.com/app/ .
# Then build the web app with VITE_PROJECT_URL set to this page's address.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim@sha256:a8cb0f33d51fa107c96fd2bd3a71aaf564ec131e9d2bdf8700944f0ed8b170d7
# Fixes come out for its packages more often than for the image.
USER root
RUN apk upgrade --no-cache
COPY apps/home/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/home/index.html apps/home/styles.css apps/home/app.js apps/home/old-links.js /usr/share/nginx/html/
COPY apps/home/img /usr/share/nginx/html/img
COPY apps/home/media /usr/share/nginx/html/media
# The logo, fonts and styles it shares with the web app.
COPY packages/ui/logo.svg /usr/share/nginx/html/ui/
COPY packages/ui/fonts /usr/share/nginx/html/ui/fonts
COPY packages/ui/styles /usr/share/nginx/html/ui/styles
# Where its links to the portals go.
ARG PORTALS=http://localhost:5173/app/
RUN sed -i "s|\"/app/|\"$PORTALS|g" /usr/share/nginx/html/index.html
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD ["wget", "-qO-", "http://127.0.0.1:8080/"]
# Straight to nginx. The base image's start script edits its settings, which are read only here.
ENTRYPOINT ["nginx", "-g", "daemon off;"]
