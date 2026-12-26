# The two images of compose.yaml: `web` serves both sites, `history` runs the hourly job.

FROM node:26.15.1-alpine3.25@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS node

FROM node AS workspace
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app
RUN corepack enable pnpm
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/app/package.json apps/app/
COPY apps/history/package.json apps/history/
COPY apps/landing/package.json apps/landing/
COPY packages/zcash/package.json packages/zcash/

# --ignore-scripts, because the root `prepare` script needs Git.
FROM workspace AS sites
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "@nosnitch/app..." --filter @nosnitch/landing
COPY . .
RUN pnpm build

FROM workspace AS history-modules
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter "@nosnitch/history..."

# It runs as uid 101. The files belong to root, so the server cannot change them.
FROM nginxinc/nginx-unprivileged:1.30.6-alpine-slim@sha256:5d8bb9437d74a600ec5dbf90c035451c724dc33eac8d3a71078f6f8612c345f6 AS web
COPY deploy/container-nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=sites /app/apps/landing/dist /srv/landing
COPY --from=sites /app/apps/app/dist /srv/app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO /dev/null http://127.0.0.1:8080/healthz

FROM node AS history
WORKDIR /app/apps/history
COPY --from=history-modules /app /app
COPY packages/zcash /app/packages/zcash
COPY apps/history ./
# A new volume takes over this folder's owner, so the job can write to it.
RUN install -d -o node -g node /app/apps/app/public
USER node
# The first run takes about 5 minutes. The start period leaves time to repeat it once.
HEALTHCHECK --interval=5m --timeout=3s --start-period=20m --retries=1 \
  CMD find /app/apps/app/public/history.bin -mmin -180 | grep -q .
# A failed run leaves the last file in place.
CMD ["sh", "-c", "while :; do if node src/main.ts; then sleep 3600; else sleep 300; fi; done"]
