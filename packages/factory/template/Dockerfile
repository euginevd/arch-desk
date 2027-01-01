FROM node:24-alpine
WORKDIR /app
COPY package.json server.js ./
COPY lib lib
COPY src src
ENV NODE_ENV=production
USER node
EXPOSE 8080
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["node", "server.js"]
