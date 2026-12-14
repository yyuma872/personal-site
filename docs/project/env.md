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
| `OWNER_EMAIL` | да | 3 | почта единственного владельца. `requireOwner` пускает в кабинет только сессию с этой почтой (сравнение без учёта регистра). `npm run owner:create` берёт её, если почта не передана аргументом |
| `DOCS_KEK` | да (рантайм) | 2 | главный ключ документов: ровно 32 байта в base64 (44 символа с `=` в конце), `openssl rand -base64 32`. Проверка строгая: символы вне base64 и другая длина отклоняются. **Потеря = потеря всех документов**, хранить копию отдельно (architecture.md §2.3) |
| `STORAGE_DRIVER` | да (рантайм) | 2 | `fs` (локально и в тестах) или `s3` (R2 или сервер). Значения по умолчанию нет намеренно: на Vercel диск временный, и `fs` молча терял бы файлы |
| `STORAGE_FS_DIR` | нет | 2 | каталог для зашифрованных файлов при `fs`, по умолчанию `.data/storage` (в `.gitignore`). Вне `public/` |
| `S3_ENDPOINT` | при `s3` | 2 | URL S3-совместимого хранилища, `https://<account>.r2.cloudflarestorage.com` для R2 |
| `S3_BUCKET` | при `s3` | 2 | имя бакета |
| `S3_ACCESS_KEY_ID` | при `s3` | 2 | ключ доступа, ограниченный одним бакетом |
| `S3_SECRET_ACCESS_KEY` | при `s3` | 2 | секрет ключа |
| `S3_REGION` | нет | 2 | по умолчанию `auto` (R2). Для MinIO обычно `us-east-1` |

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
S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_REGION=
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

Порядок первого запуска: миграции → `npm run owner:create` → сразу войти на `/dashboard/login` и настроить код. До настройки любой, кто знает пароль, может привязать свой аутентификатор.

**X-Forwarded-For.** Лимит попыток входа (5 в минуту) считается по IP из `X-Forwarded-For`, Better Auth доверяет этому заголовку, только если в нём один адрес. Поэтому перед приложением должен стоять прокси, который **перезаписывает** заголовок адресом клиента (Vercel делает это сам; nginx: `proxy_set_header X-Forwarded-For $remote_addr;`, Caddy: `header_up X-Forwarded-For {remote_host}`). Если порт Next открыт напрямую, клиент подставляет любой адрес и обходит лимит по IP. Тогда остаётся только блокировка аккаунта после 10 неверных кодов.

Значения задаются только в настройках окружения хостинга (Vercel: sensitive variables) или в секретах сервера. В репозиторий значения не попадают.
