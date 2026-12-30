# syntax=docker/dockerfile:1
# The full image carries the compiler better-sqlite3 needs when it has no prebuilt binary.
FROM node:22-bookworm AS build
WORKDIR /src
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build && pnpm --filter @hub/server deploy --legacy --prod /out

FROM node:22-bookworm-slim
ENV NODE_ENV=production DATA_DIR=/data PORT=8080 WEB_DIR=/app/web
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./
COPY --from=build /src/apps/server/dist ./dist
COPY --from=build /src/apps/server/drizzle ./drizzle
COPY --from=build /src/apps/web/dist ./web
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "dist/main.js"]
