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
└─ env/                          секреты, создаёт docker/init-env.sh (раздел 4)
   ├─ production.env, staging.env
   ├─ postgres.env, umami.env, caddy.env
```

`compose.prod.yml` и `Caddyfile` общие для окружений: их привозит любой деплой, обычно первым – staging. Правка Caddyfile в `develop` после деплоя staging действует и на боевой домен.

## 2. Подготовка VPS (один раз)

Сейчас – cloudvps.by, тариф Standart: 2 vCPU, 4 ГБ RAM, 60 ГБ NVMe, KVM, Ubuntu 24.04, бесплатный еженедельный бекап хостера (1 копия). Минимум – 2 vCPU, 2 ГБ RAM, 30 ГБ; виртуализация только KVM (на OpenVZ Docker не работает).

0. **Заказ.** Имя хоста – `srv.puzzle-up.by`, не сам домен сайта: иначе Ubuntu считает `puzzle-up.by` своим именем и на сервере направляет его на себя. Ubuntu 24.04, дополнительный IPv4 не нужен, еженедельные бекапы включить, пакеты трафика не нужны (сайту хватает включённого).
1. **Свой ключ на сервер** – в обычном «Терминале» (строка `!` в Claude Code не принимает ввод пароля):
   ```bash
   ssh-copy-id -i ~/.ssh/id_ed25519.pub root@<IP>
   ```
2. **Свой пользователь** с sudo и тем же ключом, затем пароль для sudo:
   ```bash
   ssh root@<IP> 'adduser --disabled-password --gecos "" andrey && usermod -aG sudo andrey && install -d -m 700 -o andrey -g andrey /home/andrey/.ssh && install -m 600 -o andrey -g andrey /root/.ssh/authorized_keys /home/andrey/.ssh/'
   ssh -t root@<IP> passwd andrey
   ```
   Дальше – от `andrey` через `sudo`. Root отключается последним (шаг 8).
3. **Обновления.** Именно `full-upgrade`: обычный `upgrade` не ставит новое ядро. Зеркало `ru.archive.ubuntu.com` бывает медленным – первый раз около 900 МБ:
   ```bash
   sudo apt-get update && sudo apt-get full-upgrade -y
   sudo apt-get install -y unattended-upgrades
   sudo dpkg-reconfigure -plow unattended-upgrades
   [ -f /var/run/reboot-required ] && sudo reboot
   ```
4. **Swap 2 ГБ.** В образе хостера уже может быть `/swapfile` на 512 МБ – пересоздать его, строку в `/etc/fstab` не дублировать:
   ```bash
   sudo swapoff /swapfile 2>/dev/null; sudo rm -f /swapfile
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
5. **Docker Engine и плагин Compose** – по [инструкции Docker для Ubuntu](https://docs.docker.com/engine/install/ubuntu/) (репозиторий `download.docker.com`, пакеты `docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin`). Проверить доступ к реестрам: `sudo docker pull postgres:18.7-alpine` (Docker Hub) и `sudo docker pull ghcr.io/umami-software/umami:3.5.0` (GHCR). Если Docker Hub недоступен – зеркало: `{"registry-mirrors": ["https://mirror.gcr.io"]}` в `/etc/docker/daemon.json` и `sudo systemctl restart docker`.
6. **Пользователь для деплоя и каталог:**
   ```bash
   sudo adduser --disabled-password --gecos '' deploy
   sudo usermod -aG docker deploy
   sudo install -d -o deploy -g deploy -m 750 /opt/puzzleup
   sudo install -d -o deploy -g deploy -m 700 /opt/puzzleup/env
   ```
   Группа `docker` равна root на этом сервере. Ключ `deploy` хранится только в секретах GitHub, у людей входа под `deploy` нет – команды от его имени идут через `sudo -u deploy` (раздел 7).
7. **Ключ деплоя** – на своём компьютере, без пароля:
   ```bash
   ssh-keygen -t ed25519 -N '' -C github-deploy -f puzzleup-deploy
   ```
   `puzzleup-deploy.pub` – в `/home/deploy/.ssh/authorized_keys` на сервере (каталог `700`, файл `600`, владелец `deploy`). Закрытый ключ – в секрет `DEPLOY_SSH_KEY` (раздел 5), после этого файл удалить.
8. **Файрвол, затем вход только по ключу и без root.** Правило для SSH – до включения UFW. Перед отключением root проверить в отдельном окне, что `ssh andrey@<IP>` пускает и `sudo -v` принимает пароль:
   ```bash
   sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443
   sudo ufw --force enable
   printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\n' | sudo tee /etc/ssh/sshd_config.d/10-hardening.conf
   sudo sshd -t && sudo systemctl restart ssh
   sudo sshd -T | grep -E '^(passwordauthentication|permitrootlogin) '   # оба «no»
   ```
   Файл называется `10-…`, чтобы читаться раньше `50-cloud-init.conf` хостера: в sshd действует первое значение. Docker открывает опубликованные порты в обход UFW, поэтому `ports:` в `compose.prod.yml` есть только у `caddy` – у Postgres и приложений их быть не должно. Проверка снаружи: на 80 и 443 – сразу «отказано» (открыт, никто не слушает), на 5432 и 3000 – тайм-аут.

## 3. DNS

Домен зарегистрирован у hoster.by. Записи – в их **DNS-редакторе**: «Управление DNS» → «Использовать расширенный DNS-редактор» → «Применить» (NS домена меняются на `u1.hoster.by`, `u2.hoster.by`), затем «DNS-редактор» → `puzzle-up.by` → «Добавить запись». Режим по умолчанию «Сайт размещается на хостинге HOSTER.BY» своих записей не держит: `ns1.hoster.by` отвечает REFUSED, и домен не находится.

Четыре A-записи на адрес сервера, TTL 600: `puzzle-up.by`, `www`, `dev`, `stats`. IPv6 у сервера нет – AAAA не нужны. Смена NS в зоне `.by` расходится от нескольких минут до нескольких часов; проверить, что записи уже на серверах hoster.by: `dig +short A dev.puzzle-up.by @u1.hoster.by`. Сертификаты Caddy получает сам при первом запросе, когда записи уже указывают на сервер. Если на Mac домен не открывается после того, как у всех заработал, – кэш DNS: `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`.

## 4. Файлы окружения

Файлы `env/*.env` живут только на сервере, владелец `deploy`, права `600`; в репозиторий и чаты они не попадают. Создаёт их `docker/init-env.sh`: пароли баз и внутренние секреты (`openssl rand -hex 32` – в hex нет символов, которые пришлось бы экранировать в адресе базы) генерируются на сервере и не печатаются, поля внешних сервисов остаются пустыми:

```bash
scp docker/init-env.sh docker/check-env.sh andrey@<IP>:/tmp/
ssh -t andrey@<IP> 'sudo -u deploy bash /tmp/init-env.sh'
```

Пустые поля заполнить руками – `ssh -t andrey@<IP> 'sudo -u deploy nano /opt/puzzleup/env/staging.env'` (и `caddy.env`, позже `production.env`). Проверка – печатает только имена полей, без значений; для production заодно сверяет, что бот не тот же, что у staging:

```bash
ssh -t andrey@<IP> 'sudo -u deploy bash /tmp/check-env.sh staging'
```

Ниже – что в каждом файле.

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
   Окружения и секреты можно завести из терминала (`gh api …/environments/<имя>`, `gh secret set <имя> --env <окружение>`); закрытый ключ – из файла (`< puzzleup-deploy`), не в командной строке.
3. **Образ**. Первый запуск `deploy.yml` публикует пакет `puzzleup` в GHCR закрытым, и сервер его не скачает – деплой упадёт на шаге pull. Пакет сделать публичным (https://github.com/users/ahahaharu/packages/container/package/puzzleup → Package settings → Change visibility → Public) и перезапустить job: `gh run rerun <id>`. В образе только то, что и так есть в репозитории, вместе с исходниками серверного кода в `*.js.map`; секреты – в `env/` на сервере.
4. **Репозиторий должен оставаться публичным.** Публичный пакет образа раскрывает код, а на тарифе GitHub Free у приватного репозитория не действуют секреты окружений и защита веток. Если репозиторий закрывать – сначала перевести деплой на вход сервера в GHCR с токеном job и секреты – на уровень репозитория.

## 6. Первый деплой

1. Слить PR в `develop` – `deploy.yml` соберёт образ `develop-<sha>`, скопирует файлы в `/opt/puzzleup` и запустит `deploy.sh staging develop-<sha>`: pull → Postgres → миграции → `app-staging` и `worker-staging` с ожиданием `/api/health` → Umami и Caddy → сброс кэша статусов. Последний шаг job – `/api/health` снаружи по HTTPS.
2. Вебхук тестового бота и листы тестовой Таблицы – на сервере, секреты уже там:
   ```bash
   ssh -t andrey@<IP> 'sudo -u deploy bash -c "cd /opt/puzzleup && docker compose run --rm --no-deps app-staging node set-webhook.js && docker compose run --rm --no-deps app-staging node sheets-setup.js"'
   ```
   Предупреждение Node `ExperimentalWarning: localStorage …` в выводе безвредно.
   Перед `sheets-setup.js` Таблицу нужно открыть на редактирование почте сервисного аккаунта (`docs/architecture.md`, раздел 8).
3. Umami: https://stats.puzzle-up.by, вход `admin` / `umami` – **сразу сменить пароль**. Добавить сайт `puzzle-up.by`, затем PR в `content/site.json`: `analytics.umami.scriptUrl` – `https://stats.puzzle-up.by/script.js`, `websiteId` – id сайта из Umami. Счётчик работает только на боевом адресе (ADR-056).
4. Проверить staging руками: страницы, заявка с JS и без (приходит в тестовый чат и тестовую Таблицу), кнопки статусов, `/status`.
5. Production – релиз по git flow (`docs/conventions.md`): `release/x.y.z` → `main`, тег `vX.Y.Z` → `deploy.sh production vX.Y.Z`. Перед релизом – `check-env.sh production` (раздел 4), затем шаг 2 с `app` вместо `app-staging`. Пока production не деплоился, `puzzle-up.by` отвечает 503 – Caddy не находит контейнер `app`.

## 7. Повседневное

Всё – из `/opt/puzzleup` от имени `deploy`. Своего входа у него нет: зайти под `andrey` и переключиться (`sudo` спросит пароль `andrey`):

```bash
ssh -t andrey@<IP> 'sudo -iu deploy'
cd /opt/puzzleup
```

Одной командой с компьютера – `ssh -t andrey@<IP> 'sudo -u deploy bash -c "cd /opt/puzzleup && <команда>"'`: простой `cd` перед `sudo` выполняется от `andrey`, а у него нет доступа к `/opt/puzzleup`.

- Состояние и логи: `docker compose ps`, `docker compose logs -f --tail 100 app`. Логи без персональных данных, ротация – 3 файла по 10 МБ на сервис.
- **Откат**: `./deploy.sh production v1.2.2` (или `staging develop-<sha>`) – тот же деплой со старым образом. Миграции не откатываются: старый образ должен работать с новой схемой. Неиспользуемые образы старше недели удаляются при деплое – для более старого отката образ скачается из GHCR заново.
- Правка `env/*.env` – применить пересозданием сервисов окружения: `docker compose up -d --force-recreate --no-deps app worker` (Caddy – `caddy`).
- База: `docker compose exec postgres psql -U puzzleup -d puzzleup`. Там персональные данные родителей – ничего не копировать за пределы сервера.
- Перезагрузка сервера: Docker стартует сам, сервисы поднимаются политикой `restart: unless-stopped`.
- Своих бэкапов на запуске нет (решение от 11.11.2026, `docs/architecture.md`, раздел 9). Есть еженедельный снимок диска от хостера (1 копия, панель cloudvps.by): при восстановлении теряются заявки за время после снимка – они остаются в чате и Таблице. В снимке – персональные данные; удалённые по сроку заявки живут в нём ещё до недели (ADR-074). Том `puzzleup_postgres` именованный – бэкап добавляется без переноса данных.
