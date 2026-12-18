FROM node:24-bookworm-slim AS node
FROM oven/bun:1.2.18 AS manifests
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/alerts/package.json packages/alerts/
COPY packages/doc-reader/package.json packages/doc-reader/
COPY packages/extraction-benchmark/package.json packages/extraction-benchmark/
COPY packages/image-checker/package.json packages/image-checker/
COPY packages/name-match/package.json packages/name-match/
COPY packages/rule-compiler/package.json packages/rule-compiler/
COPY packages/rule-schema/package.json packages/rule-schema/
COPY packages/validation-engine/package.json packages/validation-engine/
COPY packages/watcher/package.json packages/watcher/

FROM manifests AS development
COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN bun install --frozen-lockfile

FROM development AS build
COPY apps apps
COPY packages packages
COPY tsconfig.base.json ./
RUN bun run build

FROM development AS dependencies
RUN find . -type d -name node_modules -prune -exec rm -rf {} + \
    && bun install --frozen-lockfile --production

FROM oven/bun:1.2.18 AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 WEB_ROOT=/app/apps/web/dist \
    WATCHER_DB_PATH=/data/watcher.sqlite ALERTS_DB_PATH=/data/alerts.sqlite ALERTS_SYNC_ENABLED=false
RUN mkdir /data && chown bun:bun /data
COPY --chown=bun:bun --from=dependencies /app /app
COPY --chown=bun:bun --from=build /app/apps /app/apps
COPY --chown=bun:bun --from=build /app/packages /app/packages
COPY --chown=bun:bun scripts /app/scripts
COPY --chown=bun:bun tsconfig.base.json ./
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD ["bun", "-e", "process.exit((await fetch('http://127.0.0.1:3000/health')).ok ? 0 : 1)"]
CMD ["bun", "apps/api/src/index.ts"]
