#!/usr/bin/env bash
# Проверка /opt/puzzleup/env без вывода значений (docs/ops.md, раздел 4): имена пустых полей
# и формат заполненных. Запуск от deploy:
#   sudo -u deploy bash check-env.sh staging|production
set -uo pipefail

app=${1:-staging}
[[ $app == staging || $app == production ]] || { echo "usage: $0 staging|production" >&2; exit 2; }
cd /opt/puzzleup/env || exit 1

ok=true
check() { # файл, regex, что проверяется
  if grep -qE "$2" "$1"; then echo "$1: $3 ok"; else echo "$1: $3 – WRONG"; ok=false; fi
}

for f in "$app.env" umami.env caddy.env postgres.env; do
  [[ -f $f ]] || { echo "$f: MISSING"; ok=false; continue; }
  if grep -qE '^[A-Z_]+=$' "$f"; then
    grep -oE '^[A-Z_]+=$' "$f" | sed "s/=\$//; s/^/$f: EMPTY /"
    ok=false
  fi
done

check caddy.env "^STAGING_AUTH_HASH='\\\$2[aby]?\\\$" 'STAGING_AUTH_HASH in single quotes'
check caddy.env '^ACME_EMAIL=.+@' 'ACME_EMAIL'
check "$app.env" "^TELEGRAM_TUTORS='\{.*\}'\$" 'TELEGRAM_TUTORS in single quotes'
check "$app.env" '^TELEGRAM_BOT_TOKEN=[0-9]+:' 'TELEGRAM_BOT_TOKEN'
check "$app.env" '^TELEGRAM_LEADS_CHAT_ID=-?[0-9]+$' 'TELEGRAM_LEADS_CHAT_ID'
check "$app.env" '^TELEGRAM_ALERT_CHAT_ID=-?[0-9]+$' 'TELEGRAM_ALERT_CHAT_ID'
check "$app.env" '^GOOGLE_SHEET_ID=[A-Za-z0-9_-]{20,}$' 'GOOGLE_SHEET_ID'
check "$app.env" '^GOOGLE_SERVICE_ACCOUNT_JSON=[A-Za-z0-9+/=]{100,}$' 'GOOGLE_SERVICE_ACCOUNT_JSON (base64 in one line)'

# Боевой и тестовый бот не должны совпадать: иначе staging перехватит вебхук production.
if [[ $app == production ]] && [[ -f staging.env ]]; then
  if [[ $(grep '^TELEGRAM_BOT_TOKEN=' production.env) == "$(grep '^TELEGRAM_BOT_TOKEN=' staging.env)" ]]; then
    echo 'production.env: TELEGRAM_BOT_TOKEN is the same as in staging.env – WRONG'
    ok=false
  else
    echo 'production.env: bot differs from staging ok'
  fi
fi

$ok && echo "All checks passed for $app" || { echo "Fix the lines above"; exit 1; }
