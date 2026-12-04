# The API. Build from the repo root: docker build -f apps/api/Dockerfile .
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS build
WORKDIR /api
COPY apps/api/package.json apps/api/package-lock.json apps/api/.npmrc ./
RUN npm ci
COPY apps/api ./
RUN npm run build && npm prune --omit=dev

FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1
ENV NODE_ENV=production
WORKDIR /api
COPY --from=build /api/package.json ./
COPY --from=build /api/node_modules ./node_modules
COPY --from=build /api/dist ./dist
COPY --from=build /api/migrations ./migrations
USER node
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s CMD ["node", "-e", "fetch('http://127.0.0.1:8000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/server.js"]
