#!/usr/bin/env bash
# Однократно на новом сервере: создаёт /opt/puzzleup/env/*.env (docs/ops.md, раздел 4). Пароли
# баз и внутренние секреты генерируются здесь же и не печатаются. Поля внешних сервисов
# остаются пустыми – их заполняет человек. Если файлы уже есть – ничего не делает. Запуск от deploy:
#   sudo -u deploy bash init-env.sh
set -euo pipefail
umask 077
cd /opt/puzzleup/env

for f in postgres.env production.env staging.env umami.env caddy.env; do
  if [[ -e $f ]]; then
    echo "env/$f already exists – nothing changed" >&2
    exit 1
  fi
done

gen() { openssl rand -hex 32; }
pg_admin=$(gen)
pg_production=$(gen)
pg_staging=$(gen)
pg_umami=$(gen)

cat >postgres.env <<EOF
# Читает только Postgres. Роли и базы создаёт postgres/init.sh при первом запуске пустого тома:
# после этого смена паролей здесь сама роли не меняет.
POSTGRES_PASSWORD=$pg_admin
PUZZLEUP_DB_PASSWORD=$pg_production
PUZZLEUP_STAGING_DB_PASSWORD=$pg_staging
UMAMI_DB_PASSWORD=$pg_umami
EOF

app_env() { # окружение, адрес, роль и база, пароль
  cat <<EOF
APP_ENV=$1
SITE_URL=$2
DATABASE_URL=postgres://$3:$4@postgres:5432/$3
INTERNAL_API_SECRET=$(gen)
TELEGRAM_WEBHOOK_SECRET=$(gen)

# Заполнить руками. Без любой из строк ниже сайт и воркер не стартуют (docs/architecture.md, раздел 8).
# Токен бота – у @BotFather.
TELEGRAM_BOT_TOKEN=
# ID общего чата репетиторов (отрицательное число) и лички Андрея для предупреждений.
TELEGRAM_LEADS_CHAT_ID=
TELEGRAM_ALERT_CHAT_ID=
# Telegram ID репетиторов → id из content/tutors, в одинарных кавычках:
# TELEGRAM_TUTORS='{"123456789":"t-andrei","987654321":"t-maxim"}'
TELEGRAM_TUTORS=
# id из адреса Таблицы: docs.google.com/spreadsheets/d/<id>/edit
GOOGLE_SHEET_ID=
# Ключ сервисного аккаунта: base64 -i key.json | tr -d '\n'
GOOGLE_SERVICE_ACCOUNT_JSON=
EOF
}

{
  echo '# Production: боевой бот, общий чат, боевая Таблица.'
  app_env production https://puzzle-up.by puzzleup "$pg_production"
} >production.env

{
  echo '# Staging: отдельный тестовый бот, тестовый чат и тестовая Таблица – не боевые.'
  app_env staging https://dev.puzzle-up.by puzzleup_staging "$pg_staging"
} >staging.env

cat >umami.env <<EOF
DATABASE_URL=postgresql://umami:$pg_umami@postgres:5432/umami
APP_SECRET=$(gen)
EOF

cat >caddy.env <<'EOF'
# Почта для Let's Encrypt: туда приходят предупреждения о сертификатах.
ACME_EMAIL=
# Вход на dev.puzzle-up.by. Хеш пароля – docker run --rm -it caddy:2.11.9-alpine caddy hash-password,
# вставить в одинарных кавычках: STAGING_AUTH_HASH='$2a$14$...'
STAGING_AUTH_USER=puzzleup
STAGING_AUTH_HASH=
EOF

chmod 600 ./*.env
ls -l
echo 'Done. Fill in the empty fields: nano /opt/puzzleup/env/<file>.env'
