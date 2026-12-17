# Выкладка на тестовый стенд (Vercel Hobby)

Стенд тестовый: без коммерческого использования и без настоящих личных документов (brief.md, КТ1). Секреты вводятся только в настройках Vercel и на машине владельца, не в чат и не в репозиторий.

## 0. Ключи, которые владелец генерирует сам

На своей машине (Linux или macOS):

```bash
openssl rand -base64 32   # DOCS_KEK — главный ключ документов
openssl rand -base64 32   # BETTER_AUTH_SECRET
openssl rand -hex 24      # TELEGRAM_WEBHOOK_SECRET
openssl rand -hex 24      # CRON_SECRET
```

Копию `DOCS_KEK` сохраните в менеджере паролей и на бумаге. Без неё загруженные документы не восстановить.

## 1. Neon

1. Создайте проект в регионе **Frankfurt (eu-central-1)** с базой `personal_site`.
2. Скопируйте строку подключения **pooled** с `?sslmode=require`. Это `DATABASE_URL`.

## 2. Cloudflare R2

1. Создайте бакет `personal-site-test`.
2. Создайте API-токен «Object Read & Write» **только для этого бакета**. Получите `S3_ACCESS_KEY_ID` и `S3_SECRET_ACCESS_KEY`.
3. `S3_ENDPOINT` = `https://<account_id>.r2.cloudflarestorage.com`, `S3_BUCKET` = `personal-site-test`.

## 3. Telegram

1. @BotFather: `/newbot`, лучше отдельный тестовый бот. Получите `TELEGRAM_BOT_TOKEN`.
2. @userinfobot: ваш числовой id. Это `OWNER_TG_ID`.

## 4. Vercel

1. Import Git Repository, выберите `personal-site`. Framework: Next.js.
2. Production Branch — та, что будет выкладываться (см. вопрос о ветке в чате).
3. Environment Variables (Production). Значения с пометкой sensitive отметьте **Sensitive**:

| Переменная | Значение |
|---|---|
| `DATABASE_URL` | из Neon (sensitive) |
| `DOCS_KEK` | из шага 0 (sensitive) |
| `BETTER_AUTH_SECRET` | из шага 0 (sensitive) |
| `BETTER_AUTH_URL` | `https://<проект>.vercel.app` |
| `OWNER_EMAIL` | ваша почта для входа |
| `TRUSTED_PROXY` | `vercel` |
| `STORAGE_DRIVER` | `s3` |
| `S3_ENDPOINT`, `S3_BUCKET` | из шага 2 |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | из шага 2 (sensitive) |
| `S3_REGION` | `auto` |
| `TELEGRAM_BOT_TOKEN` | из шага 3 (sensitive) |
| `TELEGRAM_WEBHOOK_SECRET` | из шага 0 (sensitive) |
| `OWNER_TG_ID` | из шага 3 |
| `CRON_SECRET` | из шага 0 (sensitive; Vercel Cron передаёт его сам) |
| `NEXT_PUBLIC_SITE_URL` | `https://<проект>.vercel.app` |
| `NEXT_PUBLIC_TG_USERNAME` | ваш username в Telegram без @ (для кнопки «Заказать») |

4. Build Command оставьте по умолчанию. Миграции и seed работ запускаются в `vercel-build` (см. `package.json`) до `next build`.
5. Deploy.

## 5. Владелец и второй фактор (сразу после первого деплоя)

На своей машине с Node 22, из клона репозитория:

```bash
npm ci
DATABASE_URL='<из Neon>' BETTER_AUTH_SECRET='<тот же>' BETTER_AUTH_URL='https://<проект>.vercel.app' \
OWNER_EMAIL='<почта>' DOCS_KEK='<тот же>' TRUSTED_PROXY=vercel npm run owner:create
```

Доведите скрипт до строки «Второй фактор включён». Сохраните резервные коды. Пока это не сделано, не давайте никому адрес стенда.

## 6. Бот

```bash
TELEGRAM_BOT_TOKEN='…' TELEGRAM_WEBHOOK_SECRET='…' NEXT_PUBLIC_SITE_URL='https://<проект>.vercel.app' npm run bot:set-webhook
```

## 7. Проверка (делает оркестратор после «да» владельца)

- Главная, портфолио, резюме и политика открываются, консоль чистая, обе темы.
- Вход по паролю и коду, кабинет, загрузка тестового (не настоящего) документа в R2, предпросмотр, удаление.
- Работа в портфолио: добавить и снять с сайта.
- Бот: заметка, фото, PDF (отказ). Mini App из меню бота.
- Заголовки и CSP на стенде. Нагрузочного теста по стенду нет (brief.md).
