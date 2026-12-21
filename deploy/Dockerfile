# PokerMate private rooms: one file, two images (see docs/DEPLOY.md).
#   target "server": the room server (Node.js), runs as the non-root "node" user.
#   target "web":    Caddy with the built web app; HTTPS and the /ws proxy to the server.
# Build from the repository root: docker compose -f deploy/docker-compose.yml build

FROM node:26.15.1-bookworm-slim AS build
WORKDIR /src
RUN npm install -g pnpm@12.30.1
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @pokermate/server build && pnpm --filter @pokermate/web build
# Only the two packages the bundled server loads at run time (pinned in apps/server/package.json).
RUN mkdir /out && cd /out \
  && node -e "const p=require('/src/apps/server/package.json');require('fs').writeFileSync('package.json',JSON.stringify({name:'pokermate-room-server',private:true,type:'module',dependencies:{ws:p.dependencies.ws,'better-sqlite3':p.dependencies['better-sqlite3']}}))" \
  && npm install --omit=dev --no-audit --no-fund \
  && cp /src/apps/server/dist/main.js .

FROM node:26.15.1-bookworm-slim AS server
ENV NODE_ENV=production DATA_DIR=/data PORT=8080 HOST=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /out .
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "main.js"]

FROM caddy:2.11.9 AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/apps/web/dist /srv
