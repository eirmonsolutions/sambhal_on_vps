# syntax=docker/dockerfile:1
# The live site: the API and the three web apps in one image. See docs/deploy-vps.md.
# (apps/api/Dockerfile is the API alone, for docker compose on a laptop.)
FROM node:22-slim AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/types/package.json packages/types/
COPY packages/app-core/package.json packages/app-core/
COPY apps/api/package.json apps/api/
COPY apps/family/package.json apps/family/
COPY apps/staff/package.json apps/staff/
COPY apps/admin/package.json apps/admin/
RUN npm ci --no-audit --no-fund
COPY packages packages
COPY apps apps
RUN npm run build
# One at a time, so a small build machine does not run out of memory.
ENV EXPO_PUBLIC_API_URL=/api CI=1 EXPO_NO_TELEMETRY=1
RUN for app in family staff admin; do \
      (cd apps/$app && node ../../node_modules/expo/bin/cli export --platform web --output-dir /web/$app) || exit 1; \
    done

FROM node:22-slim AS runtime
WORKDIR /repo
ENV NODE_ENV=production WEB_DIR=/repo/web PORT=8080
COPY --from=build /repo/package.json /repo/package-lock.json ./
COPY --from=build /repo/packages/types/package.json packages/types/
COPY --from=build /repo/packages/app-core/package.json packages/app-core/
COPY --from=build /repo/apps/api/package.json apps/api/
COPY --from=build /repo/apps/family/package.json apps/family/
COPY --from=build /repo/apps/staff/package.json apps/staff/
COPY --from=build /repo/apps/admin/package.json apps/admin/
RUN npm ci --omit=dev --no-audit --no-fund -w @sambhal/api -w @sambhal/types && npm cache clean --force
COPY --from=build /repo/packages/types/dist packages/types/dist
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY apps/api/migrations apps/api/migrations
COPY --from=build /web web
# Where photos live when STORAGE_PROVIDER=local; mount a volume here.
RUN mkdir -p /data/photos && chown node:node /data/photos
USER node
EXPOSE 8080
CMD ["node", "apps/api/dist/index.js"]
