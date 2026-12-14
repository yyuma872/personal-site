# Этап 2b: база данных, вход, кабинет, документы, портфолио. План реализации

> **Для агентов-исполнителей:** ОБЯЗАТЕЛЬНЫЙ СКИЛЛ: superpowers:subagent-driven-development. Исполнители — агенты `backend` (сервер, БД, auth, шифрование) и `frontend` (экраны кабинета). Ревью делает оркестратор, по коду с данными также `security`. Шаги отмечаются чекбоксами.

**Цель:** закрытый кабинет владельца на том же Next.js-проекте. В него входят:
- вход по паролю и TOTP;
- главная панель с виджетами и сохранением порядка;
- зашифрованное хранилище документов;
- управление работами портфолио, которые сразу видны на сайте;
- анонимный счётчик кликов «Заказать».

Всё работает локально и в CI. Внешние аккаунты (Neon, R2, Vercel) подключаются в 2e без изменения кода.

**Архитектура:** вариант 3 из `docs/project/architecture.md`:
- Postgres через Drizzle и драйвер `pg`; подключение задаётся одним файлом, переход на Neon — сменой `DATABASE_URL`;
- файлы хранятся за интерфейсом `Storage` с двумя адаптерами: `fs` для локальной работы и тестов, `s3` для R2 и сервера;
- документы шифруются конвертно (§2.3): AES-256-GCM, ключ DEK на каждый файл, DEK обёрнут главным ключом KEK из переменной окружения;
- Better Auth с Drizzle-адаптером: email и пароль, двухфакторный вход (TOTP и резервные коды), регистрация закрыта.

**Стек:**
- drizzle-orm 0.45.4, drizzle-kit 0.31.11, pg 8.23.1;
- better-auth 1.7.30, @better-auth/drizzle-adapter 1.7.30;
- @aws-sdk/client-s3 3.1189.0;
- zod 4.6.7;
- otpauth 9.6.0 (только в тестах, чтобы генерировать коды);
- motion 15.0.2 (`Reorder`, как в утверждённом макете);
- `node:crypto`.

Версии проверены по npm 2026-12-14. API сверять по документации (context7 или официальные сайты).

**Спецификация:**
- `docs/project/brief.md`;
- `docs/project/architecture.md` (§2.2–2.5, вариант 3);
- `docs/project/legal-risks.md` (§2, §3);
- утверждённые макеты `design/mockups/10-login.html`, `11-dashboard.html`, `12-documents.html`, `14-portfolio-admin.html`;
- код этапа 2a.

## Глобальные ограничения
- **Passkey не делаем** (отложен до покупки домена). Кнопку «Войти с ключом доступа» из макета убрать.
- Один пользователь — владелец. Публичной регистрации нет. Владелец создаётся командой `npm run owner:create`, пароль вводится в терминале и не попадает ни в файлы, ни в историю.
- Секреты только в переменных окружения. Нужные переменные:
  - `DATABASE_URL`;
  - `BETTER_AUTH_SECRET`;
  - `BETTER_AUTH_URL`;
  - `DOCS_KEK` (32 байта, base64);
  - `STORAGE_DRIVER=fs|s3`, `STORAGE_FS_DIR`;
  - `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`.
  Всё перечислить в `.env.example`. Читать `.env*` агентам запрещено настройками, поэтому исполнитель пишет список в `docs/project/env.md`, а владелец переносит его в `.env.example` сам.
- Содержимое **и названия** документов шифруются (решение владельца). Поиск по названиям идёт на сервере после расшифровки, документов немного.
- Документ: не больше 4 МБ, только PDF, PNG или JPG. Тип проверяется по сигнатуре файла, а не по расширению.
- Счётчик кликов хранит только дату и число. IP, user-agent и идентификаторы не хранятся.
- Кабинет только на русском, макеты обе темы. Загрузка показывается скелетоном. Стиль AppShell — из `11-dashboard.html`.
- Все маршруты `/dashboard/*` и `/api/*`, кроме `/api/auth/*` и `POST /api/track/order`, требуют сессию с пройденным вторым фактором. Проверка делается на сервере в каждом обработчике, а не только в `proxy.ts`.
- Коммиты разрешены, ветка `claude/personal-site-brief`.

## На что смотреть при ревью
1. **Подмена документа:** изменение одного байта шифртекста, IV или тега даёт ошибку расшифровки, а не мусор. Тест в задаче 2.
2. **Неверный KEK:** приложение не стартует с некорректным `DOCS_KEK` (длина) и не отдаёт документы с чужим KEK. Тест в задаче 2.
3. **Без второго фактора:** сессия после пароля без TOTP не открывает `/dashboard` и API документов. E2E в задаче 3.
4. **Перебор пароля и кода:** после 5 неудачных попыток подряд — 429 с задержкой. Тест в задаче 3.
5. **Загрузка файла:** файл `.pdf` с содержимым PNG или EXE отклоняется, файл больше 4 МБ даёт 413. Тест в задаче 6.

---

### Task 1: база данных, схема, окружение

**Исполнитель:** backend. **Файлы:**
- `src/server/db/{client.ts,schema.ts}`;
- `drizzle.config.ts`, `drizzle/` (миграции);
- `src/env.ts` (zod-валидация серверных переменных);
- `scripts/db-local.sh` (запустить локальный Postgres 16 через `pg_ctlcluster`, создать БД `personal_site` и `personal_site_test`);
- `tests/setup/db.ts` (чистая тестовая БД на прогон);
- `.github/workflows/ci.yml` (service container postgres:16);
- `docs/project/env.md`.

**Интерфейсы:**
- `db` (Drizzle);
- таблицы: Better Auth (генерировать их CLI), `documents`, `works`, `dashboard_layout`, `order_clicks(day date pk, count int)`, `site_settings(key pk, value jsonb)`.

Схема `documents`: `id uuid`, `category enum('certificate','contract','resume','other')`, `name_enc bytea`, `name_iv bytea`, `mime`, `size int`, `storage_key`, `dek_wrapped bytea`, `dek_iv bytea`, `iv bytea`, `tag bytea`, `show_on_site bool default false`, `locale text null`, `created_at`, `updated_at`.

- [ ] Тест: миграции применяются к пустой БД; `env.ts` падает с понятной ошибкой без `DATABASE_URL`.
- [ ] Реализация и миграции. `npm run db:migrate`, `db:generate`.
- [ ] Unit и интеграционные тесты против `personal_site_test` зелёные. Коммит.

### Task 2: хранилище файлов и конвертное шифрование

**Исполнитель:** backend. **Файлы:**
- `src/server/storage/{types.ts,fs.ts,s3.ts,index.ts}`;
- `src/server/crypto/{envelope.ts,kek.ts}`;
- тесты `tests/unit/{envelope,storage-fs,storage-s3}.test.ts`.

**Интерфейсы:**
- `interface Storage { put(key, body: Buffer, contentType): Promise<void>; get(key): Promise<Buffer>; delete(key): Promise<void>; }`;
- `encryptFile(plain: Buffer): { cipher: Buffer; iv; tag; dekWrapped; dekIv }`;
- `decryptFile(rec): Buffer`;
- `encryptName(name)` и `decryptName(rec)` (тем же KEK, отдельный DEK не нужен).

Шаги:
- [ ] Тесты:
  - шифрование и расшифровка дают исходные данные;
  - изменённый байт в шифртексте, IV, теге или `dekWrapped` вызывает исключение;
  - чужой KEK вызывает исключение;
  - `DOCS_KEK` не длиной 32 байта не принимается;
  - fs-адаптер: put, get, delete, а ключ с `..` отклоняется;
  - s3-адаптер: команды и параметры проверяются через мок клиента, сеть не используется.
- [ ] Реализация на `node:crypto` (AES-256-GCM, IV 12 байт), без внешних криптобиблиотек.
- [ ] Тесты зелёные. Коммит.

### Task 3: вход (пароль и TOTP), защита маршрутов

**Исполнитель:** backend, экран входа — frontend. **Файлы:**
- `src/server/auth.ts`, `src/app/api/auth/[...all]/route.ts`, `src/lib/auth-client.ts`;
- `scripts/owner-create.ts` (пароль запрашивается в терминале без эха; TOTP настраивается при первом входе);
- `src/app/dashboard/login/page.tsx`, `src/app/dashboard/layout.tsx`;
- `src/server/guard.ts`;
- e2e `tests/e2e/auth.spec.ts`.

**Интерфейсы:** `requireOwner(): Promise<Session>` (бросает 401/403 и требует пройденный второй фактор). Он используется во всех server actions и маршрутах кабинета.

- [ ] Тесты:
  - вход по паролю переводит на шаг TOTP, верный код (генерирует `otpauth` по секрету тестового владельца) ведёт на `/dashboard`, неверный показывает ошибку;
  - сессия без второго фактора получает отказ на `/dashboard` и `/api/documents`;
  - 5 неверных попыток дают 429;
  - регистрация (`/api/auth/sign-up/email`) отвечает ошибкой.
- [ ] Better Auth: email и пароль, плагин two-factor (TOTP и резервные коды), rate limit, `disableSignUp`, cookie `secure` в production. Сверить по документации 1.7.30.
- [ ] Первый вход: если TOTP не настроен, показать QR и резервные коды, затем потребовать код.
- [ ] Экран входа по `10-login.html`: шаги «пароль», «код», «ошибка», «первая настройка», без passkey.
- [ ] Тесты зелёные. Проверка `security` по auth-коду. Коммит.

### Task 4: оболочка кабинета и главная панель

**Исполнитель:** frontend и backend. **Файлы:**
- `src/app/dashboard/{page.tsx,loading.tsx}`;
- `src/components/dashboard/{AppShell.tsx,widgets/*.tsx,EditLayout.tsx}`;
- `src/server/dashboard.ts` (server actions `getLayout`, `saveLayout`);
- e2e `tests/e2e/dashboard.spec.ts`.

**Интерфейсы:**
- `type WidgetId = 'orderClicks'|'recentDocs'|'recentNotes'|'quickUpload'|'botStatus'|…`;
- `dashboard_layout` хранит массив `WidgetId` в порядке показа.

- [ ] Тесты:
  - порядок виджетов после перестановки сохраняется после перезагрузки;
  - «Добавить блок» добавляет виджет;
  - виджет кликов показывает данные из `order_clicks` за 7 и 30 дней;
  - «Последние заметки» и «Статус бота» показывают пустое состояние «появится в этапе базы знаний / бота».
- [ ] Перенос из `11-dashboard.html`, перестановка через `Reorder` (как утверждено).
- [ ] Тесты зелёные. Коммит.

### Task 5: счётчик кликов «Заказать»

**Исполнитель:** backend. **Файлы:**
- `src/app/api/track/order/route.ts`;
- `src/components/shell/OrderButton.tsx` (`trackOrderClick` через `navigator.sendBeacon`);
- `tests/unit/track.test.ts`, `tests/e2e/track.spec.ts`.

- [ ] Тесты:
  - POST увеличивает счётчик за текущий день (UTC+5, Казахстан), в БД попадают только `day` и `count`;
  - GET даёт 405;
  - больше 30 запросов в минуту с одного источника дают 429 (ограничение в памяти процесса, без записи IP в БД);
  - клик в браузере отправляет beacon и открывает Telegram.
- [ ] Реализация. Тесты зелёные. Коммит.

### Task 6: документы

**Исполнитель:** backend (API) и frontend (экран). **Файлы:**
- `src/server/documents.ts` (actions: `listDocuments`, `uploadDocument`, `renameDocument`, `deleteDocument`, `setShowOnSite`);
- `src/app/api/documents/[id]/route.ts` (отдача расшифрованного файла владельцу, `Content-Disposition`);
- `src/app/files/resume-[locale].pdf/route.ts` (публичная отдача резюме, отмеченного «на сайте», 404 если такого нет);
- `src/app/dashboard/documents/page.tsx`, `src/components/dashboard/documents/*`;
- e2e `tests/e2e/documents.spec.ts`.

- [ ] Тесты:
  - загрузка PDF шифруется: в хранилище нет исходных байтов и названия;
  - список показывает расшифрованные названия; переименование и удаление работают (удаление убирает объект из хранилища);
  - подмена расширения и файл больше 4 МБ отклоняются;
  - «Показывать на сайте» для резюме ru делает `/files/resume-ru.pdf` доступным без входа, снятие отметки снова даёт 404;
  - без входа `/api/documents/:id` даёт 401.
- [ ] Экран по `12-documents.html`: этапы «Шифрую… Загружаю… Готово», поиск, фильтры, предпросмотр, удаление с подтверждением.
- [ ] Ссылка PDF в резюме (2a) ведёт на `/files/resume-{locale}.pdf`. Для en при отсутствии английской версии отдаётся ru.
- [ ] Тесты зелёные. Проверка `security`. Коммит.

### Task 7: портфолио из кабинета

**Исполнитель:** backend и frontend. **Файлы:**
- `src/server/works.ts`;
- `src/content/works.ts` (теперь читает из БД, сигнатура `getWorks(locale)` становится async);
- `src/app/dashboard/portfolio/page.tsx`, `src/components/dashboard/portfolio/*`;
- seed `scripts/seed-works.ts` (переносит 10 заглушек из 2a в БД);
- e2e `tests/e2e/portfolio-admin.spec.ts`.

**Интерфейсы:** обложки и скриншоты работ публичные, их не шифруем. Ключ в хранилище `public/works/<id>/<file>`, отдача через `/media/works/...`.

- [ ] Тесты:
  - добавленная в кабинете работа с «показывать на сайте» появляется на `/ru/portfolio` после `revalidateTag('works')`;
  - снятая отметка её скрывает;
  - порядок перетаскиванием сохраняется;
  - публичные страницы остаются статическими с ревалидацией.
- [ ] Экран по `14-portfolio-admin.html`. Тесты 2a по портфолио проходят на данных из БД после seed.
- [ ] Тесты зелёные. Коммит.

### Task 8: заголовки безопасности, бэкап, итоговая проверка

**Исполнитель:** backend. **Файлы:**
- `next.config.ts` (заголовки: CSP с nonce или строгий список, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`, HSTS в production);
- `scripts/backup.sh` (`pg_dump`, шифрование `age` или `openssl` публичным ключом, ключ берётся из переменной);
- `docs/project/backup.md` (как запускать, как восстанавливать, репетиция восстановления);
- e2e `tests/e2e/headers.spec.ts`.

- [ ] Тесты:
  - заголовки на публичных страницах и в кабинете;
  - CSP не ломает частицы, шрифты и OG-картинку (консоль чистая, тесты 2a проходят).
- [ ] Репетиция: дамп, затем восстановление в пустую БД, затем `count(*)` по таблицам совпадает. Вывод приложить в отчёт.
- [ ] Полный прогон lint, typecheck, test, build, e2e. Скриншоты кабинета 1440 и 390 в обеих темах кладутся в `docs/project/screenshots/2b/`. Коммит.
- [ ] После задачи `security` пишет отчёт `docs/project/security-2b.md`; находки закрываются до перехода к 2c.
