#!/bin/sh
# Первый запуск пустого тома Postgres (compose.prod.yml): базы окружений и Umami, у каждой
# своя роль-владелец. Staging не подключится к боевой базе и наоборот. Пароли – из
# env/postgres.env (docs/ops.md). На существующем томе скрипт не запускается.
set -eu

psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  --set production_password="$PUZZLEUP_DB_PASSWORD" \
  --set staging_password="$PUZZLEUP_STAGING_DB_PASSWORD" \
  --set umami_password="$UMAMI_DB_PASSWORD" <<'SQL'
CREATE ROLE puzzleup LOGIN PASSWORD :'production_password';
CREATE ROLE puzzleup_staging LOGIN PASSWORD :'staging_password';
CREATE ROLE umami LOGIN PASSWORD :'umami_password';

CREATE DATABASE puzzleup OWNER puzzleup;
CREATE DATABASE puzzleup_staging OWNER puzzleup_staging;
CREATE DATABASE umami OWNER umami;

-- По умолчанию к любой базе может подключиться любая роль (PUBLIC).
REVOKE ALL ON DATABASE puzzleup, puzzleup_staging, umami FROM PUBLIC;
SQL
