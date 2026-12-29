FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.11.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json ./apps/api/package.json
RUN pnpm --filter @kvit/api install --frozen-lockfile

FROM deps AS build
COPY apps/api ./apps/api
RUN pnpm --filter @kvit/api build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/api/package.json ./apps/api/package.json

USER node
WORKDIR /app/apps/api
EXPOSE 3140
CMD ["sh", "-c", "set -e; if [ \"$NODE_ENV\" = \"production\" ] && [ -z \"$DB_APP_PASSWORD\" ]; then echo 'ERROR: DB_APP_PASSWORD must be set when NODE_ENV=production' >&2; exit 1; fi; DATABASE_URL=\"${MIGRATION_DATABASE_URL:-$DATABASE_URL}\" node ./node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js; if [ \"$SEED_DEMO\" = \"true\" ]; then DATABASE_URL=\"${MIGRATION_DATABASE_URL:-$DATABASE_URL}\" node dist/database/seeds/seed-demo.js; fi; unset MIGRATION_DATABASE_URL DB_APP_PASSWORD DEMO_USER_PASSWORD DEMO_INVITE_TOKEN; exec node dist/main.js"]
