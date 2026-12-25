# Переменные окружения

Агентам читать `.env*` запрещено, поэтому список ведётся здесь. Владелец переносит его в `.env.example` (без значений) и в свой `.env.local`.

Next.js сам читает `.env*`. `drizzle.config.ts` грузит те же файлы через `@next/env` (`loadEnvConfig`), поэтому `npm run db:migrate` и `db:generate` видят тот же `DATABASE_URL`, что и приложение. CLI Better Auth (`npm run auth:generate`) сам читает `.env` и `.env.local`, но для генерации ему переменные не нужны.

Серверные переменные проверяет `src/env.ts` (zod). Модуль помечен `server-only`, в клиентский код его не импортировать. При ошибке выводятся имя переменной и требование к ней, значение не печатается.

Проверка при старте: `src/instrumentation.ts` (`register`) на node runtime динамически импортирует `src/instrumentation-node.ts`, тот вызывает `getEnv()` и при ошибке завершает процесс с кодом 1. Без этого Next 16 продолжает слушать порт и отвечает 500 на каждый запрос. Значит, `npm start` требует `DATABASE_URL`, `DOCS_KEK`, `STORAGE_DRIVER`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` и `OWNER_EMAIL`. `next build` переменных не требует: БД и Better Auth создаются лениво (`getDb()`, `getAuth()`) при первом запросе.

## Список

| Переменная | Обязательна | С какой задачи проверяется в `src/env.ts` | Формат и назначение |
|---|---|---|---|
| `DATABASE_URL` | да (рантайм, миграции) | 1 | `postgres://user:password@host:5432/db` или `postgresql://…`. Для Neon в конце `?sslmode=require` |
| `BETTER_AUTH_SECRET` | да | 3 | случайная строка не короче 32 символов: `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | да | 3 | базовый URL сайта, например `http://localhost:3000`. С него же Better Auth берёт доверенный origin для проверки CSRF |
| `OWNER_EMAIL` | да | 3 | почта единственного владельца (после смены почты в кабинете действует `site_settings.owner_email`). `requireOwner` пускает в кабинет только сессию с этой почтой (сравнение без учёта регистра). `npm run owner:create` берёт её, если почта не передана аргументом |
| `DOCS_KEK` | да (рантайм) | 2 | главный ключ документов: ровно 32 байта в base64 (44 символа с `=` в конце), `openssl rand -base64 32`. Проверка строгая: символы вне base64 и другая длина отклоняются. **Потеря = потеря всех документов**, хранить копию отдельно (architecture.md §2.3) |
| `STORAGE_DRIVER` | да (рантайм) | 2 | `fs` (локально и в тестах) или `s3` (R2 или сервер). Значения по умолчанию нет намеренно: на Vercel диск временный, и `fs` молча терял бы файлы |
| `STORAGE_FS_DIR` | нет | 2 | каталог для зашифрованных файлов при `fs`, по умолчанию `.data/storage` (в `.gitignore`). Вне `public/` |
| `S3_ENDPOINT` | при `s3` | 2 | URL S3-совместимого хранилища, `https://<account>.r2.cloudflarestorage.com` для R2 |
| `S3_BUCKET` | при `s3` | 2 | имя бакета |
| `S3_ACCESS_KEY_ID` | при `s3` | 2 | ключ доступа, ограниченный одним бакетом |
| `S3_SECRET_ACCESS_KEY` | при `s3` | 2 | секрет ключа |
| `S3_REGION` | нет | 2 | по умолчанию `auto` (R2). Для MinIO обычно `us-east-1` |
| `TRUSTED_PROXY` | нет (на сервере за прокси — да) | 2b | откуда брать IP клиента для лимитов: пусто, `nginx`, `vercel`, `cloudflare` или список IP/CIDR прокси через запятую. Подробно в разделе «Продакшен → IP клиента» |
| `LEADS_STORE` | нет | 3 | По умолчанию `on` (решение владельца 2026-12-25): заявки с формы сохраняются в базу, видны в разделе «Заявки» и приходят в бота. `off`: форма открывает Telegram с готовым текстом, сайт ничего не получает. Закон РК требует хранить такие данные в Казахстане, базу и бэкапы нужно туда перенести: `docs/project/legal/site-notes.md`. Форма и политика статические: значение читается и при сборке, после смены нужна новая сборка |
| `TELEGRAM_BOT_TOKEN` | нет (для бота и Mini App) | 2d | токен от @BotFather, `123456:ABC...`. Только в переменных окружения: не логируется и не попадает в ответы. Без него `/api/bot` и `/api/cron/daily` отвечают 503, виджет «Бот» показывает «Не подключён» |
| `TELEGRAM_WEBHOOK_SECRET` | нет (для бота) | 2d | секрет webhook, 1–256 символов `A-Z a-z 0-9 _ -` (`openssl rand -hex 32`). Тот же уходит в `setWebhook` (`npm run bot:set-webhook`); Telegram шлёт его в `X-Telegram-Bot-Api-Secret-Token`, без совпадения `/api/bot` отвечает 401 |
| `OWNER_TG_ID` | нет (для бота) | 2d | числовой id владельца в Telegram (узнать у @userinfobot). Бот отвечает только ему; имя пользователя не годится |
| `CRON_SECRET` | нет (для cron) | 2d | не короче 16 символов (`openssl rand -base64 32`). `/api/cron/daily` принимает только `Authorization: Bearer <CRON_SECRET>`; Vercel Cron подставляет заголовок сам, если переменная задана. `vercel.json`: запуск в 02:00 UTC (07:00 Алматы). На VPS: системный cron с `curl -H "Authorization: Bearer $CRON_SECRET"` |
| `SMTP_URL` | нет (для смены почты) | настройки | `smtps://user:password@host:465` или `smtp://user:password@host:587` (STARTTLS обязателен). Подходит Gmail с паролем приложения: `smtps://you%40gmail.com:пароль@smtp.gmail.com:465` (`@` в логине пишется как `%40`). Без `SMTP_URL` и `MAIL_FROM` смена почты в кабинете выключена |
| `MAIL_FROM` | вместе с `SMTP_URL` | настройки | адрес отправителя: `you@gmail.com` или `Сайт <you@gmail.com>` |
| `MAIL_CAPTURE_FILE` | нет (только тесты) | настройки | письма дописываются в этот файл вместо отправки. Действует только без `VERCEL` и при `BETTER_AUTH_URL` на `localhost`/`127.0.0.1`, иначе игнорируется |
| `GITHUB_TOKEN` | нет (для закрытых репозиториев) | проекты | fine-grained personal access token только на чтение: GitHub → Settings → Developer settings → Fine-grained tokens, выбрать нужные репозитории, права **Contents: Read-only**, **Pull requests: Read-only**, **Metadata: Read-only**. Без токена работают только публичные репозитории и лимит 60 запросов в час (с токеном 5000). Уходит только на `https://api.github.com`, не логируется |

Музыка: при `s3` в бакете нужно настроить CORS, а `STORAGE_DRIVER` и `S3_ENDPOINT` должны быть заданы и при сборке (из них берётся CSP для `/tma`). Пошагово: [music.md](music.md).

Только для скриптов бэкапа (`scripts/backup.sh`, `scripts/restore.sh`, см. `docs/project/backup.md`); приложение их не читает:

| Переменная | Где нужна | Назначение |
|---|---|---|
| `BACKUP_AGE_RECIPIENT` | `backup.sh` | публичный ключ age (`age1...`), на него шифруется бэкап. Можно вместо него `BACKUP_AGE_RECIPIENTS_FILE` (файл с ключами) |
| `BACKUP_DIR` | `backup.sh` | каталог бэкапов, по умолчанию `./backups` |
| `BACKUP_KEEP_DAYS` | `backup.sh` | необязательно: удалять свои бэкапы старше N дней |
| `BACKUP_AGE_IDENTITY` | `restore.sh` | путь к файлу с приватным ключом age. На сервере с БД его не должно быть |
| `TARGET_DATABASE_URL` | `restore.sh` | необязательно: целевая БД, если не передана вторым аргументом |
| `RESTORE_FORCE` | `restore.sh` | `1` разрешает восстановление в непустую БД (`--clean --if-exists`) |

Только для тестов:

| Переменная | Значение по умолчанию | Назначение |
|---|---|---|
| `DATABASE_URL_TEST` | `postgres://personal_site:dev@localhost:5432/personal_site_test` (задано в `tests/setup/db.ts`) | БД интеграционных тестов и e2e. Каждый прогон её **полностью очищает** (`drop schema public cascade`) и применяет миграции. Не направлять на рабочую БД: e2e откажется работать с базой без суффикса `_test` |

Интеграционные тесты получают одноразовый `BETTER_AUTH_SECRET` и тестовые `BETTER_AUTH_URL`, `OWNER_EMAIL` из `vitest.config.ts`. E2E (`playwright.config.ts`, `webServer.env`) задаёт серверу всё сам: `DATABASE_URL` тестовой БД, `DOCS_KEK` (из окружения или одноразовый), `STORAGE_DRIVER=fs`, тестовые `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `OWNER_EMAIL` (`tests/e2e/support/env.ts`). Эти значения годятся только для тестовой БД.

## Шаблон для `.env.example`

```dotenv
DATABASE_URL=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=
OWNER_EMAIL=
DOCS_KEK=
STORAGE_DRIVER=
STORAGE_FS_DIR=
TRUSTED_PROXY=
S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_REGION=
SMTP_URL=
MAIL_FROM=
GITHUB_TOKEN=
```

## Локальная разработка (без Docker)

```bash
npm run db:local       # scripts/db-local.sh: старт Postgres 16 (pg_ctlcluster), роль и базы; идемпотентен
npm run db:migrate     # применить миграции к DATABASE_URL
npm run owner:create   # создать владельца: почта из аргумента или OWNER_EMAIL, пароль вводится без эха дважды
npm test               # unit и integration (integration требует БД)
npm run test:unit      # без БД
```

Локальный dev-пример, только для своей машины. Пароль `dev` задан в `scripts/db-local.sh` и годится только для локального Postgres:

```dotenv
DATABASE_URL=postgres://personal_site:dev@localhost:5432/personal_site
STORAGE_DRIVER=fs
BETTER_AUTH_URL=http://localhost:3000
OWNER_EMAIL=you@example.com
# DOCS_KEK= и BETTER_AUTH_SECRET= сгенерировать свои: openssl rand -base64 32
```

Если тестовая БД недоступна, `npm test` падает с сообщением «Тестовая БД недоступна… запустите scripts/db-local.sh». Тесты не пропускаются молча.

## CI

`.github/workflows/ci.yml` поднимает service container `postgres:16` (пользователь `personal_site`, пароль `dev`, БД `personal_site_test`; это одноразовая БД раннера, а не секрет) и задаёт `DATABASE_URL_TEST`. Шаги: миграции на пустую БД, затем проверка, что схема не требует новой миграции, затем `npm test`. Для `next build` переменные не нужны: публичные страницы БД не используют. Для e2e (`npm start` внутри Playwright) CI генерирует одноразовый `DOCS_KEK` (`openssl rand -base64 32`, маскируется в логе) и задаёт `STORAGE_DRIVER=fs` и `DATABASE_URL`. Интеграционные тесты берут одноразовый KEK из `vitest.config.ts`.

## Продакшен

Порядок первого запуска: миграции → `npm run owner:create`. Скрипт сразу настраивает второй фактор в терминале (QR, ключ, проверка кода, резервные коды), поэтому вход одним паролем невозможен с первого дня.

### Восстановление доступа

Почту или мастер-пароль сейфа сменил кто-то другой. Нужен доступ к базе (Neon: SQL Editor). Сначала сделать копию базы.

**Почта.** Смена `OWNER_EMAIL` не поможет: `owner_email` в базе важнее. Подставить свою почту вместо `you@example.com`:

```sql
begin;
delete from session;
update "user" set email = 'you@example.com' where email = (select value #>> '{}' from site_settings where key = 'owner_email');
delete from site_settings where key = 'owner_email';
delete from email_change;
commit;
```

`OWNER_EMAIL` должна совпадать с этой почтой. Раз чужой знал пароль и код, оба надо заменить: `delete from "user" where email = 'you@example.com';`, затем `npm run owner:create`. Документы, заметки, проекты и сейф к пользователю не привязаны и останутся; расстановка блоков главной сбросится.

**Сейф.** Записи не тронуты, заменены только обёртки ключа. Прежние лежат в `vault_history` 30 дней. Завершить сессии (`delete from session;`), найти нужную версию (`select version, replaced_at from vault_history order by version;`) и вернуть её:

```sql
update vault set password = h.password, recovery = h.recovery, version = vault.version + 1
from vault_history h where h.version = 1; -- номер нужной версии
```

После этого снова действуют прежние мастер-пароль и код восстановления.

### IP клиента (`TRUSTED_PROXY`)

Лимиты по IP: вход и шаги второго фактора в Better Auth (5 в минуту, `advanced.ipAddress`), счётчик «Заказать» и загрузка документов (30 в минуту, свои лимитеры). Все берут IP из одной функции `src/server/client-ip.ts` (`clientIp(req)` и `ipAddressOptions` для Better Auth), источник задаёт `TRUSTED_PROXY`:

| Значение | Заголовок | Когда |
|---|---|---|
| пусто (по умолчанию) | никакой | прокси нет. Next не передаёт адрес сокета в `Request`, а `X-Forwarded-For` от клиента пропускает как есть, поэтому заголовкам не верим: все запросы делят один ключ лимита. Подмена заголовка лимит не обходит, но 5 неверных входов в минуту от постороннего закрывают вход и владельцу. Для продакшена не годится |
| `nginx` | `X-Real-IP` | свой nginx (или Caddy) перед Next, который **перезаписывает** заголовок адресом соединения (пример ниже) |
| `vercel` | `X-Vercel-Forwarded-For` | Vercel. Платформа перезаписывает заголовок и внешних адресов не пропускает (документация Vercel, «Request headers») |
| `cloudflare` | `CF-Connecting-IP` | Cloudflare перед сервером. Порт сервера должен быть закрыт для всех, кроме адресов Cloudflare, иначе заголовок подделают |
| `10.0.0.5,10.0.0.0/24` | `X-Forwarded-For` | прокси, который **дописывает** адрес в цепочку (`$proxy_add_x_forwarded_for`). Цепочка разбирается справа, перечисленные адреса прокси пропускаются, первый чужой адрес считается клиентом. Указывать точные адреса прокси, не широкий частный диапазон |

Неверное значение останавливает запуск (`src/env.ts`). Порт Next в любом варианте, кроме Vercel, не должен быть доступен снаружи мимо прокси.

Пример nginx для `TRUSTED_PROXY=nginx`. Важно, что заголовки **ставятся заново**, а не дописываются: что бы ни прислал клиент, Next увидит адрес соединения.

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host              $host;
    proxy_set_header X-Real-IP         $remote_addr;
    proxy_set_header X-Forwarded-For   $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Если nginx сам стоит за балансировщиком, сначала восстановить адрес клиента модулем `realip` (`set_real_ip_from <адрес балансировщика>; real_ip_header X-Forwarded-For; real_ip_recursive on;`), тогда `$remote_addr` уже адрес клиента.

Форма заявки (`/api/leads`) берёт адрес из той же функции: 5 запросов в час с адреса. При пустом `TRUSTED_PROXY` предела на отправителя нет, остаётся общий на сайт, поэтому на Vercel и за nginx переменную нужно задать.

Блокировка аккаунта (10 неверных паролей подряд, 15 минут) и одноразовость кода TOTP от IP не зависят.

### Сессия кабинета

Задаётся в коде (`src/server/auth-options.ts`, блок `session`), переменных нет: сессия живёт **3 дня** (`expiresIn`), срок продлевается не чаще раза в **сутки** при заходе (`updateAge`). Значит, без заходов сессия кончается через 3 дня после последнего продления, а украденная cookie живёт не дольше этого. Сессии, выданные до включения второго фактора, кабинет не пускает (`auth_guard.two_factor_enabled_at`, architecture.md).

Значения задаются только в настройках окружения хостинга (Vercel: sensitive variables) или в секретах сервера. В репозиторий значения не попадают.

### Бот: подключение

1. Задать четыре переменные выше в окружении сервера.
2. `npm run bot:set-webhook` (адрес берётся из `BETTER_AUTH_URL`, нужен https; или `npm run bot:set-webhook -- https://site.example`). Скрипт ставит webhook с `secret_token` и `allowed_updates=["message"]` и кнопку меню Mini App `/tma` в личном чате владельца.
3. Написать боту: заметка, ссылка или фото попадут на страницу «Входящие» базы знаний. PDF и файлы больше 4 МБ бот не принимает: документы только через кабинет.
