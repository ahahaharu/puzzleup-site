# syntax=docker/dockerfile:1
# Один образ на сайт и воркер (docs/architecture.md, раздел 9): `node server.js` и
# `node worker.js`, служебные команды – `node migrate.js`, `revalidate.js`, `set-webhook.js`,
# `sheets-setup.js` (tsup.config.ts). Сборка – из корня репозитория:
#   docker build -f docker/Dockerfile .
# Контексту нужен `.git`: из истории sitemap берёт `lastmod` (ADR-055).

# Мажорная версия – та же, что в .nvmrc; патч закреплён, чтобы образ собирался одинаково.
ARG NODE_VERSION=26.13.1

FROM node:${NODE_VERSION}-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# В Node 26 нет corepack: pnpm ставится по версии из `packageManager`.
RUN npm install --global --no-fund --no-audit "$(node -p "require('./package.json').packageManager")"
# Без скриптов: `prepare` ставит git-хуки lefthook, а git в этом слое нет. Из install-скриптов
# зависимостей нужен только esbuild (pnpm-workspace.yaml) – его сборка запускается отдельно.
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts && pnpm rebuild esbuild

FROM deps AS build
RUN apt-get update \
    && apt-get install --yes --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*
COPY . .
# content:check → next build → tsup. Базы при сборке нет: статусы занятости – из MDX (ADR-053).
RUN pnpm build

FROM base AS runner
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000
# Standalone-вывод без статики и public – они кладутся рядом
# (https://nextjs.org/docs/app/api-reference/config/next-config-js/output). Владелец – `node`:
# кэш Next.js пишет на диск контейнера (docs/architecture.md, раздел 4).
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/dist ./
# Путь миграций – относительно рабочего каталога (src/server/db/migrate.ts).
COPY --from=build --chown=node:node /app/src/server/db/migrations ./src/server/db/migrations
USER node
EXPOSE 3000
CMD ["node", "server.js"]
