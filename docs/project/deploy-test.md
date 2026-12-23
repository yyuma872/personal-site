# Выкладка на тестовый стенд: пошаговая инструкция

Время: около часа. Нужны компьютер (Windows, macOS или Linux) и браузер.

Стенд тестовый. Загружайте в него только тестовые файлы, настоящие документы туда не кладите.

**Главное правило:** секреты (ключи, токены, пароли, строку подключения к базе) никому не отправляйте: ни в чат, ни в почту, ни в мессенджер. Они вставляются только в настройки Vercel и в терминал на вашем компьютере. Если секрет случайно куда-то ушёл, сгенерируйте новый и замените его.

Пока идёте по шагам, открывайте блокнот **на своём компьютере** (не облачный) и записывайте туда значения. Удалите этот файл, когда закончите.

---

## Шаг 1. Слить pull request в `main`

1. Откройте https://github.com/yyuma872/personal-site/pull/1.
2. Прокрутите вниз до зелёной кнопки **Merge pull request** и нажмите её, затем **Confirm merge**.
3. Ветку можно не удалять.

После этого в `main` лежит весь код сайта.

---

## Шаг 2. Подготовить компьютер

Это понадобится в шаге 3 и в шагах 9–10.

1. Установите **Node.js 22 LTS** с https://nodejs.org (кнопка LTS). Проверка в терминале: `node -v` должен показать `v22…`.
   - Терминал на Windows: «PowerShell». На macOS: «Терминал».
2. Установите **Git** с https://git-scm.com (на macOS он обычно уже есть). Проверка: `git --version`.
3. Скачайте проект:
   ```bash
   git clone https://github.com/yyuma872/personal-site.git
   cd personal-site
   npm ci
   ```
   Команда `npm ci` идёт пару минут. Если репозиторий приватный, Git попросит войти в GitHub, войдите.

---

## Шаг 3. Сгенерировать секреты

В папке `personal-site` выполните:

```bash
npm run secrets:generate
```

Появятся четыре значения: `DOCS_KEK`, `BETTER_AUTH_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`. Скопируйте их в блокнот.

**`DOCS_KEK` сохраните дополнительно** в менеджере паролей (1Password, Bitwarden, Keychain и т. п.) и на бумаге. Без него загруженные документы прочитать нельзя: восстановить его не сможет никто.

Старые значения, которые вы отправили в чат, не используйте.

---

## Шаг 4. Neon (база данных)

1. Войдите на https://console.neon.tech.
2. **New Project**:
   - Name: `personal-site-test`;
   - Postgres version: 16 или новее;
   - Region: **AWS Europe Central 1 (Frankfurt)**;
   - **Create project**.
3. На странице проекта нажмите **Connect** (или «Connection Details»):
   - Database: `neondb` (по умолчанию, оставьте);
   - включите **Connection pooling** (pooled);
   - скопируйте строку, она начинается с `postgresql://` и заканчивается `?sslmode=require`.
4. Запишите её в блокнот как **`DATABASE_URL`**.

---

## Шаг 5. Cloudflare R2 (хранилище файлов)

1. Войдите на https://dash.cloudflare.com, слева выберите **R2 Object Storage**. Если R2 ещё не подключён, нажмите **Purchase/Enable R2**. Бесплатный тариф даёт 10 ГБ, но Cloudflare может попросить карту.
2. **Create bucket**:
   - Bucket name: `personal-site-test`;
   - Location: Automatic;
   - **Create bucket**.
3. Вернитесь на главную R2. Справа есть блок **Account details**, скопируйте **Account ID**. Запишите в блокнот:
   **`S3_ENDPOINT`** = `https://<Account ID>.r2.cloudflarestorage.com`.
4. На главной R2 нажмите **Manage API tokens** (или «API» → «Manage R2 API Tokens»), затем **Create API token**:
   - Token name: `personal-site-test`;
   - Permissions: **Object Read & Write**;
   - Specify bucket(s): **Apply to specific buckets only**, выберите `personal-site-test`;
   - TTL: Forever (или срок, после которого вы его обновите);
   - **Create API Token**.
5. На следующем экране значения показываются один раз. Скопируйте в блокнот:
   - **Access Key ID** — это `S3_ACCESS_KEY_ID`;
   - **Secret Access Key** — это `S3_SECRET_ACCESS_KEY`.
6. Для музыкального плеера настройте в этом бакете CORS: [music.md](music.md). Без этого треки не загрузятся из браузера.

---

## Шаг 6. Telegram

1. В Telegram откройте **@BotFather**, отправьте `/newbot`:
   - имя, например `DEPLOY test`;
   - username с окончанием `bot`, например `deploy_test_xxxx_bot`.
2. BotFather пришлёт токен вида `123456789:AA…`. Это **`TELEGRAM_BOT_TOKEN`**.
3. Откройте **@userinfobot** и отправьте `/start`. Число в строке `Id` — это **`OWNER_TG_ID`**.
4. Ваш username в Telegram (без `@`) — это **`NEXT_PUBLIC_TG_USERNAME`**. На него ведёт кнопка «Заказать» на сайте.

---

## Шаг 7. Vercel: создать проект и вписать переменные

1. Войдите на https://vercel.com, нажмите **Add New… → Project**.
2. В «Import Git Repository» найдите `personal-site` и нажмите **Import**. Если его нет в списке, нажмите **Adjust GitHub App Permissions** и дайте доступ к репозиторию.
3. На экране настройки:
   - Project Name: `personal-site-test`. Адрес будет `https://personal-site-test.vercel.app`. Если имя занято, Vercel предложит другое, запишите итоговый адрес;
   - Framework Preset: **Next.js** (определится сам);
   - Root Directory, Build Command, Install Command: оставьте по умолчанию.
4. Раскройте **Environment Variables** и добавьте по одной. Слева Key, справа Value, затем **Add**:

| Key | Value | Откуда |
|---|---|---|
| `DATABASE_URL` | `postgresql://…?sslmode=require` | шаг 4 |
| `DOCS_KEK` | значение из шага 3 | шаг 3 |
| `BETTER_AUTH_SECRET` | значение из шага 3 | шаг 3 |
| `TELEGRAM_WEBHOOK_SECRET` | значение из шага 3 | шаг 3 |
| `CRON_SECRET` | значение из шага 3 | шаг 3 |
| `BETTER_AUTH_URL` | `https://personal-site-test.vercel.app` | адрес проекта |
| `NEXT_PUBLIC_SITE_URL` | `https://personal-site-test.vercel.app` | адрес проекта |
| `OWNER_EMAIL` | ваша почта для входа в кабинет | — |
| `TRUSTED_PROXY` | `vercel` | — |
| `STORAGE_DRIVER` | `s3` | — |
| `S3_ENDPOINT` | `https://<Account ID>.r2.cloudflarestorage.com` | шаг 5 |
| `S3_BUCKET` | `personal-site-test` | шаг 5 |
| `S3_ACCESS_KEY_ID` | Access Key ID | шаг 5 |
| `S3_SECRET_ACCESS_KEY` | Secret Access Key | шаг 5 |
| `S3_REGION` | `auto` | — |
| `TELEGRAM_BOT_TOKEN` | токен от BotFather | шаг 6 |
| `OWNER_TG_ID` | число из @userinfobot | шаг 6 |
| `NEXT_PUBLIC_TG_USERNAME` | ваш username без `@` | шаг 6 |

5. Нажмите **Deploy**. Сборка идёт 3–6 минут. В это время Vercel сам создаёт таблицы в Neon и заполняет работы портфолио.

**Если сборка упала:** откройте лог (Deployments → упавший деплой → Building). Чаще всего это опечатка в `DATABASE_URL`. Скопируйте из лога **только текст ошибки, без строк с секретами** и пришлите мне.

---

## Шаг 8. Отметить секреты как Sensitive и проверить адрес

1. Vercel → проект → **Settings → Environment Variables**.
2. У каждой переменной из списка ниже нажмите «⋯ → Edit», включите **Sensitive** и сохраните: `DATABASE_URL`, `DOCS_KEK`, `BETTER_AUTH_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `TELEGRAM_BOT_TOKEN`.
3. На вкладке **Settings → Domains** посмотрите адрес проекта. Если он отличается от `https://personal-site-test.vercel.app`, исправьте `BETTER_AUTH_URL` и `NEXT_PUBLIC_SITE_URL`.
4. После любых правок переменных: **Deployments → последний деплой → ⋯ → Redeploy**.

Проверка: откройте адрес стенда. Должна появиться главная с DEPLOY.

---

## Шаг 9. Создать владельца и включить код из приложения

Делается сразу после первого деплоя, до того как вы кому-либо покажете адрес.

1. Установите на телефон приложение-аутентификатор: Google Authenticator, 1Password, Aegis и т. п.
2. В терминале в папке `personal-site` подставьте значения из блокнота **в кавычках**:

   macOS и Linux:
   ```bash
   DATABASE_URL='…' BETTER_AUTH_SECRET='…' BETTER_AUTH_URL='https://personal-site-test.vercel.app' \
   OWNER_EMAIL='…' DOCS_KEK='…' TRUSTED_PROXY=vercel npm run owner:create
   ```

   Windows (PowerShell):
   ```powershell
   $env:DATABASE_URL='…'; $env:BETTER_AUTH_SECRET='…'; $env:BETTER_AUTH_URL='https://personal-site-test.vercel.app'
   $env:OWNER_EMAIL='…'; $env:DOCS_KEK='…'; $env:TRUSTED_PROXY='vercel'
   npm run owner:create
   ```
3. Скрипт попросит дважды ввести пароль (минимум 12 символов, на экране он не отображается). Потом покажет QR-код: отсканируйте его приложением-аутентификатором и введите 6 цифр.
4. Скрипт напечатает **резервные коды**. Сохраните их в менеджере паролей: они нужны, если потеряете телефон.
5. Убедитесь, что в конце написано **«Второй фактор включён»**. Если скрипт прервался, запустите его снова.
6. Закройте терминал, чтобы секреты не остались в его истории. На macOS и Linux дополнительно выполните `history -c`.

Проверка: откройте `https://personal-site-test.vercel.app/dashboard`. Войдите по почте и паролю, затем введите код из приложения.

---

## Шаг 10. Подключить бота

В той же папке:

macOS и Linux:
```bash
TELEGRAM_BOT_TOKEN='…' TELEGRAM_WEBHOOK_SECRET='…' OWNER_TG_ID='…' BETTER_AUTH_URL='https://personal-site-test.vercel.app' npm run bot:set-webhook
```

Windows (PowerShell):
```powershell
$env:TELEGRAM_BOT_TOKEN='…'; $env:TELEGRAM_WEBHOOK_SECRET='…'; $env:OWNER_TG_ID='…'; $env:BETTER_AUTH_URL='https://personal-site-test.vercel.app'
npm run bot:set-webhook
```

Проверка:
- напишите боту «тест». Он должен ответить «Сохранено во Входящие»;
- у бота в меню должна появиться кнопка Mini App.

---

## Шаг 11. Сообщить мне

Пришлите в чат **только адрес стенда**, например `https://personal-site-test.vercel.app`. Секреты не присылайте.

Дальше я попрошу у вас отдельное «да» и проверю стенд:
- страницы и обе темы;
- вход;
- загрузку тестового документа в R2;
- портфолио;
- бот и Mini App;
- заголовки безопасности.

Нагрузочного теста не будет.

---

## Если что-то пошло не так

| Что видно | Что сделать |
|---|---|
| Сборка падает на `db:migrate` | Проверьте `DATABASE_URL`: целиком, с `?sslmode=require`, pooled |
| Главная открывается, вход пишет ошибку | `BETTER_AUTH_URL` должен точно совпадать с адресом стенда, с `https://` и без `/` в конце. Затем Redeploy |
| «Слишком много попыток» при входе | Подождите 15 минут. Проверьте, что `TRUSTED_PROXY=vercel` |
| Документ не загружается | Проверьте `S3_*`: endpoint с Account ID, токен на нужный бакет с правами Read & Write |
| Музыка не загружается | CORS бакета и адрес сайта в нём: [music.md](music.md) |
| Бот молчит | Повторите шаг 10. Проверьте, что `OWNER_TG_ID` — ваше число из @userinfobot |
| Mini App пишет «Нет доступа» | Это `OWNER_TG_ID`. После исправления сделайте Redeploy |
