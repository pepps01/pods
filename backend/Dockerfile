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
# MIGRATE_ON_START=true applies migrations and seeds categories before the API starts
# (for single-service hosts; on AWS, migrations run as a one-off task instead).
CMD ["sh", "-c", "if [ \"$MIGRATE_ON_START\" = \"true\" ]; then node dist/db/migrate.js && node dist/db/seed.js; fi && exec node dist/main.js"]
