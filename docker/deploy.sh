#!/usr/bin/env bash
# Деплой одного окружения на сервере (docs/architecture.md, раздел 9; docs/ops.md):
#   ./deploy.sh staging develop-<sha>
#   ./deploy.sh production v1.2.3
# Запускает deploy.yml по SSH из /opt/puzzleup. Второе окружение не перезапускается.
set -euo pipefail

usage() {
  echo "usage: $0 staging|production <image tag>" >&2
  exit 2
}
[[ $# -eq 2 ]] || usage
environment=$1
tag=$2
[[ $tag =~ ^[A-Za-z0-9._-]+$ ]] || usage

case $environment in
  staging) app=app-staging worker=worker-staging tag_var=STAGING_TAG ;;
  production) app=app worker=worker tag_var=PRODUCTION_TAG ;;
  *) usage ;;
esac

cd "$(dirname "$0")"

# .env рядом с compose.prod.yml: COMPOSE_FILE, чтобы ручные `docker compose …` в этом каталоге
# работали без -f, и теги образов окружений.
touch .env
set_env() {
  if grep -q "^$1=" .env; then
    sed -i "s/^$1=.*/$1=$2/" .env
  else
    echo "$1=$2" >>.env
  fi
}
export COMPOSE_FILE=compose.prod.yml
set_env COMPOSE_FILE "$COMPOSE_FILE"

# Новый тег – в окружении этого запуска: compose берёт его раньше значения из .env, а в .env
# он попадает только после успешного деплоя. Иначе упавший деплой оставил бы в .env образ,
# который ручной `docker compose up` поднял бы без миграций.
export "$tag_var=$tag"

log() { echo "==> $*"; }

log "Pull $app, $worker: $tag"
docker compose pull --quiet "$app" "$worker"

log 'Start postgres'
docker compose up --detach --wait postgres

log 'Migrate'
docker compose run --rm --no-deps "$app" node migrate.js

log "Start $app, $worker"
docker compose up --detach --wait --wait-timeout 120 --no-deps "$app" "$worker"

set_env "$tag_var" "$tag"

# Общие сервисы: при первом деплое создаются, потом не перезапускаются. Caddyfile мог
# измениться – Caddy перечитывает его без перезапуска.
log 'Start umami, caddy'
docker compose up --detach --wait --wait-timeout 180 --no-deps umami caddy
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile

# Страницы в образе собраны со статусами занятости из MDX (ADR-053). Запрос – изнутри
# контейнера, мимо Caddy и basic auth staging.
log 'Revalidate availability cache'
docker compose exec -T "$app" node revalidate.js http://127.0.0.1:3000

# Неиспользуемые образы старше недели: для отката остаются свежие (docs/ops.md).
docker image prune --all --force --filter until=168h >/dev/null

log "Deployed $environment: $tag"
