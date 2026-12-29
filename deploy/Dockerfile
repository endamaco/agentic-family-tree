# Built from the root of the archive by deploy/docker-compose.yml. The archive is checked and compiled here,
# and the finished image holds only the site and the server: no data/, no research, no letters.
FROM python:3.13-slim AS site
WORKDIR /archive
COPY . .
RUN python3 tools/build.py

FROM node:22-bookworm-slim AS deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
# better-sqlite3 brings ready-made files for each system: nothing to compile, and no script to run.
RUN npm ci --omit=dev --ignore-scripts

FROM node:22-bookworm-slim
WORKDIR /app/server
ARG VERSION=local
ENV NODE_ENV=production PORT=3100 DATA_DIR=/data STATUS_FILE=/state/update.json NODE_OPTIONS=--max-old-space-size=160 VERSION=$VERSION
RUN mkdir /data && chown node:node /data
COPY --from=deps /app/server/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY server/public ./public
COPY --from=site /archive/site /app/site
USER node
EXPOSE 3100
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s \
  CMD node -e "const u=process.env.BASE_URL.trim().replace(/[/]+$/,'');fetch('http://127.0.0.1:'+process.env.PORT+new URL(u+'/health').pathname).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "src/main.js"]
