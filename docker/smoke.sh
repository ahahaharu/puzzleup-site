#!/usr/bin/env bash
# Проверка собранного образа (ci.yml, job docker): миграции, сайт, оптимизация фото,
# ревалидация и воркер – в контейнерах, теми же командами, что на сервере (deploy.sh).
# Нужен Postgres на DATABASE_URL, доступный из сети хоста:
#   DATABASE_URL=postgres://… docker/smoke.sh <образ>
set -euo pipefail

image=${1:?usage: $0 <image>}
: "${DATABASE_URL:?DATABASE_URL is not set}"
# Только для этой проверки: контейнеры живут, пока идёт скрипт.
export INTERNAL_API_SECRET=smoke-test-secret-not-used-anywhere-else
site=http://127.0.0.1:3000

cleanup() {
  status=$?
  if [[ $status -ne 0 ]]; then
    for name in smoke-app smoke-worker; do
      echo "--- docker logs $name"
      docker logs "$name" 2>&1 | tail -40 || true
    done
  fi
  docker rm --force smoke-app smoke-worker >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT

container() {
  docker run --network host --env DATABASE_URL --env INTERNAL_API_SECRET "$@"
}

echo '==> migrate.js'
container --rm "$image" node migrate.js

echo '==> server.js, worker.js'
container --detach --name smoke-app "$image" >/dev/null
container --detach --name smoke-worker "$image" node worker.js >/dev/null

for _ in $(seq 30); do
  curl --silent --fail --output /dev/null "$site/api/health" && break
  sleep 1
done
curl --silent --show-error --fail "$site/api/health"
echo

for path in / /tutors/andrei '/_next/image?url=%2Ftutors%2Fandrei.jpeg&w=640&q=75'; do
  echo "==> GET $path"
  curl --silent --show-error --fail --output /dev/null "$site$path"
done

echo '==> revalidate.js'
docker exec smoke-app node revalidate.js "$site"

echo '==> worker'
sleep 3
[[ $(docker inspect --format '{{.State.Running}}' smoke-worker) == true ]]
docker logs smoke-worker 2>&1 | grep --quiet '"event":"started"'

echo 'Image smoke test passed'
