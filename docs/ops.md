# Сервер и деплой

Как подготовить VPS, выкатить staging и production и что делать потом. Как это устроено – `docs/architecture.md`, разделы 1, 8 и 9. Файлы – в `docker/` и `.github/workflows/deploy.yml`.

## 1. Что работает на сервере

Один VPS, Docker Compose (`docker/compose.prod.yml`), каталог `/opt/puzzleup`:

| Сервис | Что делает | Адрес снаружи |
|---|---|---|
| `caddy` | HTTPS, заголовки, basic auth staging; единственный с открытыми портами (80, 443) | – |
| `app`, `worker` | production: сайт и воркер, образ `ghcr.io/ahahaharu/puzzleup:vX.Y.Z` | puzzle-up.by (www – редирект) |
| `app-staging`, `worker-staging` | staging: тот же образ `develop-<sha>` | dev.puzzle-up.by |
| `postgres` | базы `puzzleup`, `puzzleup_staging`, `umami`, у каждой своя роль | – |
| `umami` | статистика без cookie | stats.puzzle-up.by |

```
/opt/puzzleup/
├─ compose.prod.yml, deploy.sh   ┐
├─ caddy/Caddyfile               ├ копирует deploy.yml при каждом деплое
├─ postgres/init.sh              ┘
├─ .env                          теги образов окружений (пишет deploy.sh) и COMPOSE_FILE
└─ env/                          секреты, создаются руками (раздел 4)
   ├─ production.env, staging.env
   ├─ postgres.env, umami.env, caddy.env
```

`compose.prod.yml` и `Caddyfile` общие для окружений: их привозит любой деплой, обычно первым – staging. Правка Caddyfile в `develop` после деплоя staging действует и на боевой домен.

## 2. Подготовка VPS (один раз)

Ubuntu 24.04, минимум 2 vCPU, 2 ГБ RAM, 30 ГБ SSD (комфортно 4 ГБ RAM). Команды – от своего пользователя с `sudo`.

1. Обновления и автоматические security-обновления:
   ```bash
   sudo apt-get update && sudo apt-get upgrade -y
   sudo apt-get install -y unattended-upgrades
   sudo dpkg-reconfigure -plow unattended-upgrades
   ```
2. Вход только по ключу. Сначала проверить, что свой ключ пускает, затем:
   ```bash
   printf 'PasswordAuthentication no\nPermitRootLogin no\n' | sudo tee /etc/ssh/sshd_config.d/10-hardening.conf
   sudo systemctl restart ssh
   ```
3. Файрвол – SSH, HTTP и HTTPS (443/udp – HTTP/3):
   ```bash
   sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443
   sudo ufw enable
   ```
   Docker открывает опубликованные порты в обход UFW. Поэтому порты (`ports:`) в `compose.prod.yml` есть только у `caddy` – у Postgres и приложений их быть не должно.
4. Swap 2 ГБ:
   ```bash
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
5. Docker Engine и плагин Compose – по [инструкции Docker для Ubuntu](https://docs.docker.com/engine/install/ubuntu/) (репозиторий `download.docker.com`, пакеты `docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin`). Если Docker Hub с сервера недоступен, образы `postgres` и `caddy` можно тянуть через зеркало: `{"registry-mirrors": ["https://mirror.gcr.io"]}` в `/etc/docker/daemon.json` и `sudo systemctl restart docker`. Образы сайта и Umami – в GHCR.
6. Пользователь для деплоя и каталог:
   ```bash
   sudo adduser --disabled-password --gecos '' deploy
   sudo usermod -aG docker deploy
   sudo install -d -o deploy -g deploy -m 750 /opt/puzzleup
   sudo install -d -o deploy -g deploy -m 700 /opt/puzzleup/env
   ```
   Группа `docker` равна root на этом сервере: ключ `deploy` хранится только в секретах GitHub.
7. Ключ деплоя – на своём компьютере, без пароля:
   ```bash
   ssh-keygen -t ed25519 -N '' -C github-deploy -f puzzleup-deploy
   ```
   `puzzleup-deploy.pub` – в `/home/deploy/.ssh/authorized_keys` на сервере (каталог `700`, файл `600`, владелец `deploy`). Закрытый ключ – в секрет `DEPLOY_SSH_KEY` (раздел 5), после этого файл удалить.

## 3. DNS

A-записи (и AAAA, если у VPS есть IPv6) на адрес сервера: `puzzle-up.by`, `www.puzzle-up.by`, `dev.puzzle-up.by`, `stats.puzzle-up.by`. Сертификаты Caddy получает сам при первом запросе, когда записи уже указывают на сервер.

## 4. Файлы окружения

Файлы `env/*.env` создаются на сервере от пользователя `deploy`, права `600`. В репозиторий и чаты они не попадают. Пароли и секреты – `openssl rand -hex 32`: в hex нет символов, которые пришлось бы экранировать в адресе базы.

Значения в одинарных кавычках Compose берёт как есть; без кавычек он подставляет `$…` – поэтому хеш пароля и JSON – в кавычках.

`env/postgres.env` – читает только Postgres, роли и базы создаёт `postgres/init.sh` при первом запуске пустого тома:

```
POSTGRES_PASSWORD=
PUZZLEUP_DB_PASSWORD=
PUZZLEUP_STAGING_DB_PASSWORD=
UMAMI_DB_PASSWORD=
```

`env/production.env` – переменные приложения, их смысл – `.env.example` и `docs/architecture.md`, раздел 8. В staging и production обязательны все: без любой из них `app` и `worker` не стартуют и пишут в лог имя переменной.

```
APP_ENV=production
SITE_URL=https://puzzle-up.by
DATABASE_URL=postgres://puzzleup:<PUZZLEUP_DB_PASSWORD>@postgres:5432/puzzleup
INTERNAL_API_SECRET=
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
TELEGRAM_LEADS_CHAT_ID=
TELEGRAM_ALERT_CHAT_ID=
TELEGRAM_TUTORS='{"<Telegram ID>":"t-andrei","<Telegram ID>":"t-maxim"}'
GOOGLE_SHEET_ID=
GOOGLE_SERVICE_ACCOUNT_JSON=        # base64 -w0 < key.json
```

`env/staging.env` – то же, но `APP_ENV=staging`, `SITE_URL=https://dev.puzzle-up.by`, база `puzzleup_staging` с ролью `puzzleup_staging` и своим паролем, тестовый бот, тестовый чат и тестовая Таблица. Секреты – свои, не боевые.

`env/umami.env`:

```
DATABASE_URL=postgresql://umami:<UMAMI_DB_PASSWORD>@postgres:5432/umami
APP_SECRET=
```

`env/caddy.env` – почта для Let's Encrypt и вход на staging:

```
ACME_EMAIL=
STAGING_AUTH_USER=
STAGING_AUTH_HASH='<хеш>'
```

Хеш – `docker run --rm -it caddy:2.11.9-alpine caddy hash-password` (пароль спрашивается без эха и не остаётся в истории).

`.env` рядом с `compose.prod.yml` создаёт `deploy.sh`: в нём `COMPOSE_FILE`, чтобы `docker compose` в `/opt/puzzleup` работал без `-f`, и теги образов окружений. Руками его не правят.

## 5. GitHub

1. **Окружения** (Settings → Environments): `staging` – деплой только из ветки `develop`; `production` – только из тегов `v*`, по желанию с подтверждением человеком (Required reviewers).
2. **Секреты** каждого окружения (одинаковые, сервер один):
   - `DEPLOY_HOST` – адрес сервера;
   - `DEPLOY_USER` – `deploy`;
   - `DEPLOY_SSH_KEY` – закрытый ключ из раздела 2;
   - `DEPLOY_KNOWN_HOSTS` – вывод `ssh-keyscan -t ed25519 <адрес>`. Отпечаток сверить с `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` на сервере: так деплой не примет подменённый сервер.
3. **Образ**. Первый запуск `deploy.yml` публикует пакет `puzzleup` в GHCR закрытым, и сервер его не скачает – деплой упадёт на шаге pull. Пакет сделать публичным (Packages → puzzleup → Package settings → Change visibility → Public) и перезапустить job. В образе только то, что и так есть в публичном репозитории; секреты – в `env/` на сервере.

## 6. Первый деплой

1. Слить PR в `develop` – `deploy.yml` соберёт образ `develop-<sha>`, скопирует файлы в `/opt/puzzleup` и запустит `deploy.sh staging develop-<sha>`: pull → Postgres → миграции → `app-staging` и `worker-staging` с ожиданием `/api/health` → Umami и Caddy → сброс кэша статусов. Последний шаг job – `/api/health` снаружи по HTTPS.
2. Вебхук тестового бота и листы тестовой Таблицы – на сервере, секреты уже там:
   ```bash
   cd /opt/puzzleup
   docker compose run --rm --no-deps app-staging node set-webhook.js
   docker compose run --rm --no-deps app-staging node sheets-setup.js
   ```
   Перед `sheets-setup.js` Таблицу нужно открыть на редактирование почте сервисного аккаунта (`docs/architecture.md`, раздел 8).
3. Umami: https://stats.puzzle-up.by, вход `admin` / `umami` – **сразу сменить пароль**. Добавить сайт `puzzle-up.by`, затем PR в `content/site.json`: `analytics.umami.scriptUrl` – `https://stats.puzzle-up.by/script.js`, `websiteId` – id сайта из Umami. Счётчик работает только на боевом адресе (ADR-056).
4. Проверить staging руками: страницы, заявка с JS и без (приходит в тестовый чат и тестовую Таблицу), кнопки статусов, `/status`.
5. Production – релиз по git flow (`docs/conventions.md`): `release/x.y.z` → `main`, тег `vX.Y.Z` → `deploy.sh production vX.Y.Z`. Затем шаг 2 с `app` вместо `app-staging`.

## 7. Повседневное

Всё – из `/opt/puzzleup` под пользователем `deploy`.

- Состояние и логи: `docker compose ps`, `docker compose logs -f --tail 100 app`. Логи без персональных данных, ротация – 3 файла по 10 МБ на сервис.
- **Откат**: `./deploy.sh production v1.2.2` (или `staging develop-<sha>`) – тот же деплой со старым образом. Миграции не откатываются: старый образ должен работать с новой схемой. Неиспользуемые образы старше недели удаляются при деплое – для более старого отката образ скачается из GHCR заново.
- Правка `env/*.env` – применить пересозданием сервисов окружения: `docker compose up -d --force-recreate --no-deps app worker` (Caddy – `caddy`).
- База: `docker compose exec postgres psql -U puzzleup -d puzzleup`. Там персональные данные родителей – ничего не копировать за пределы сервера.
- Перезагрузка сервера: Docker стартует сам, сервисы поднимаются политикой `restart: unless-stopped`.
- Бэкапов на запуске нет (решение от 11.11.2026, `docs/architecture.md`, раздел 9). Том `puzzleup_postgres` именованный – бэкап добавляется без переноса данных.
