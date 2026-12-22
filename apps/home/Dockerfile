# The project page (desk.arcvault.com.au): static files only. Build from the repo root:
# docker build -f apps/home/Dockerfile .
FROM nginxinc/nginx-unprivileged:1.31.7-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e
COPY apps/home/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/home/index.html apps/home/styles.css /usr/share/nginx/html/
# The logo, fonts and styles it shares with the web app.
COPY packages/ui/logo.svg /usr/share/nginx/html/ui/
COPY packages/ui/fonts /usr/share/nginx/html/ui/fonts
COPY packages/ui/styles /usr/share/nginx/html/ui/styles
USER 101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s CMD ["wget", "-qO-", "http://127.0.0.1:8080/"]
