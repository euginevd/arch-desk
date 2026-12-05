# The API, with the review engine (packages/review). Build from the repo root:
#   docker build -f apps/api/Dockerfile .
FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1 AS build
# The same layout as the repo, so the API's link to ../../packages/review resolves.
WORKDIR /repo/packages/review
COPY packages/review/package.json packages/review/package-lock.json packages/review/.npmrc ./
RUN npm ci
COPY packages/review ./
# The test engine (promptfoo) has optional cloud and file-format extras the review never loads.
RUN npm run build && npm prune --omit=dev --omit=optional
WORKDIR /repo/apps/api
COPY apps/api/package.json apps/api/package-lock.json apps/api/.npmrc ./
RUN npm ci
COPY apps/api ./
RUN npm run build && npm prune --omit=dev

FROM node:26.13.1-bookworm-slim@sha256:5df79989ed685e09f0a98019db4cebfb22fb9df1a53c0161664a011f7ff6b0f1
ENV NODE_ENV=production
COPY --from=build /repo/packages/review/package.json /repo/packages/review/
COPY --from=build /repo/packages/review/dist /repo/packages/review/dist
COPY --from=build /repo/packages/review/node_modules /repo/packages/review/node_modules
WORKDIR /repo/apps/api
COPY --from=build /repo/apps/api/package.json ./
COPY --from=build /repo/apps/api/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/migrations ./migrations
USER node
EXPOSE 8100
HEALTHCHECK --interval=10s --timeout=3s CMD ["node", "-e", "fetch('http://127.0.0.1:8100/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/server.js"]
