# Build from the repo root: docker build -f backend/Dockerfile .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @pods/api... build \
 && pnpm --filter @pods/api deploy --prod --legacy /out

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out .
COPY --from=build /repo/backend/drizzle ./drizzle
USER node
EXPOSE 4000
# The same image runs the worker with: node dist/worker.js
CMD ["node", "dist/main.js"]
