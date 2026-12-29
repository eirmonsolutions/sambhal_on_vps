# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/types/package.json packages/types/
COPY apps/api/package.json apps/api/
RUN npm install --workspaces --include-workspace-root
COPY packages/types packages/types
COPY apps/api apps/api
RUN npm run build -w @sambhal/types && npm run build -w @sambhal/api

FROM node:22-alpine AS runtime
WORKDIR /repo
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY packages/types/package.json packages/types/
COPY apps/api/package.json apps/api/
RUN npm install --workspaces --include-workspace-root --omit=dev
COPY --from=build /repo/packages/types/dist packages/types/dist
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY apps/api/migrations apps/api/migrations
# the uploads volume takes its ownership from this folder; without it the
# unprivileged user below cannot save photos
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/index.js"]
