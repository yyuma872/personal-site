# Этап 2d: Telegram-бот и Mini App. План реализации

> **Для агентов-исполнителей:** ОБЯЗАТЕЛЬНЫЙ СКИЛЛ: superpowers:subagent-driven-development. Исполнители — `telegram` (бот, initData, API) и `frontend` (экраны Mini App), модель Sonnet, так как владелец экономит лимит. Ревью делает оркестратор: lint, typecheck, test, build. Полный e2e запускает исполнитель.

**Цель:**
- Личный бот владельца принимает заметки, ссылки и фото (во «Входящие» базы знаний) и присылает уведомления: ежедневную сводку кликов «Заказать» и события кабинета.
- Mini App `/tma` по утверждённому макету: быстрая заметка, загрузка фото и файлов, лента уведомлений.
- Виджет «Бот» на главной панели показывает живой статус.
- Всё работает и проверяется без настоящего Telegram. Токены понадобятся только при деплое (2e).

**Архитектура (architecture.md §2.5):**
- Бот работает только через webhook `/api/bot` на grammY с `secret_token`. Обработчик идемпотентный, обработанные `update_id` хранятся в таблице.
- Пускаем только владельца: `from.id === OWNER_TG_ID`. Остальным бот отвечает одной фразой и больше ничего не делает.
- Mini App шлёт `initData` в заголовке `Authorization: tma <initData>`. Сервер проверяет подпись (`@tma.js/init-data-node`), свежесть `auth_date` (не старше 1 часа) и `user.id === OWNER_TG_ID`.
- Документы через бота и Mini App не принимаются (§2.5): только заметки, ссылки, фото и обычные файлы. Фото кладутся в базу знаний на страницу «Входящие» как закрытые картинки. Файлы до 4 МБ — туда же ссылкой.

**Стек:** grammy 1.48.0, @tma.js/init-data-node 2.0.8 (MIT, версии проверены 2026-12-17). SDK Mini App на клиенте — официальный `telegram-web-app.js` с telegram.org, загружается только на `/tma`. API сверять по core.telegram.org/bots/webapps и grammy.dev.

**Спецификация:** `docs/project/brief.md`, `architecture.md` §2.2 и §2.5, макет `design/mockups/20-miniapp.html`, планы 2b и 2c.

## Глобальные ограничения
- Новые переменные окружения: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OWNER_TG_ID`, `CRON_SECRET`. Описать их в `docs/project/env.md`. Без них сайт и кабинет работают, а бот и Mini App отвечают 503.
- Токен бота никогда не логируется и не возвращается в ответах.
- Сообщения бота на русском, коротко.
- Mini App только на русском, обе темы через `--tg-theme-*` с фолбэком на наши токены. Загрузка показывается скелетоном, прогресс — полосой.
- CSP: на `/tma` разрешить `https://telegram.org` в `script-src` и `frame-ancestors` для `https://web.telegram.org`. Остальной сайт не менять.

## На что смотреть при ревью
1. **Чужой пользователь** пишет боту или открывает Mini App с валидной подписью, но не своим id: данных нет, ответ 403. Тесты в задачах 1 и 2.
2. **Повтор update** от Telegram с тем же `update_id` не создаёт вторую заметку. Тест в задаче 1.
3. **Поддельный или старый initData:** неверная подпись или `auth_date` старше часа дают 401. Тест в задаче 2.
4. **Webhook без верного `X-Telegram-Bot-Api-Secret-Token`** отвечает 401 и ничего не обрабатывает. Тест в задаче 1.
5. **Файл больше 4 МБ или PDF**, отправленный через бота или Mini App, отклоняется с понятным ответом: документы только через кабинет. Тесты в задачах 1 и 2.

---

### Task 1: бот и уведомления

**Исполнитель:** telegram (Sonnet).

**Файлы:**
- `src/server/bot/{bot.ts,handlers.ts,notify.ts,inbox.ts}`;
- `src/app/api/bot/route.ts`;
- `src/app/api/cron/daily/route.ts`;
- таблицы `processed_updates(update_id pk, at)`, `notifications(id, kind, text, created_at, read_at)`, `bot_status(key pk, value jsonb)` и миграция;
- виджет `botStatus`;
- `scripts/bot-set-webhook.ts`;
- тесты `tests/unit/bot.test.ts`, `tests/integration/bot.test.ts`.

**Интерфейсы:**
- `getInboxPageId()`: находит или создаёт страницу «Входящие» в базе знаний;
- `addInboxNote(text)` и `addInboxPhoto(buffer, caption)`;
- `notifyOwner(kind, text)`: пишет в `notifications` и отправляет в Telegram, если есть токен.

Тесты на фейковых update: grammY `bot.handleUpdate` с заранее заданным `botInfo`, сетевые вызовы перехватываются transformer'ом API.

- [ ] Тесты:
  - текст от владельца попадает в «Входящие», бот отвечает «Сохранено во Входящие»;
  - ссылка сохраняется как ссылка;
  - фото (мок `getFile` и скачивания) сохраняется как картинка;
  - PDF или файл больше 4 МБ отклоняется;
  - чужой id отклоняется;
  - повтор `update_id` не дублирует запись;
  - без секрета ответ 401;
  - `/api/cron/daily` с `Authorization: Bearer CRON_SECRET` отправляет сводку кликов за вчера, без секрета даёт 401;
  - виджет показывает время последнего update и наличие токена.
- [ ] Реализация. `scripts/bot-set-webhook.ts` вызывает `setWebhook` с `secret_token` и `allowed_updates`, плюс `setChatMenuButton` для Mini App. Тесты зелёные. Коммит.

### Task 2: API Mini App

**Исполнитель:** telegram (Sonnet).

**Файлы:**
- `src/server/tma-auth.ts` (`requireTmaOwner(req)`);
- `src/app/api/tma/{notes,files,feed}/route.ts`;
- `tests/unit/tma-auth.test.ts`, `tests/integration/tma.test.ts`.

**Интерфейсы:**
- `POST /api/tma/notes {text, tag?}` → `addInboxNote`;
- `POST /api/tma/files` (multipart, до 4 МБ; фото через перекодирование, файлы кроме PDF — как вложение);
- `GET /api/tma/feed?cursor` → `notifications` по убыванию, плюс отметка «прочитано».

- [ ] Тесты:
  - валидная подпись владельца даёт 200;
  - чужой id даёт 403;
  - неверная подпись или `auth_date` старше 1 часа дают 401;
  - нет заголовка — 401;
  - PDF даёт 415;
  - больше 4 МБ — 413;
  - лента возвращает уведомления из задачи 1.
  Подпись в тестах генерируется функцией `sign` из той же библиотеки с тестовым токеном.
- [ ] Реализация. Тесты зелёные. Коммит.

### Task 3: экраны Mini App

**Исполнитель:** frontend (Sonnet).

**Файлы:**
- `src/app/tma/{layout.tsx,page.tsx}`;
- `src/components/tma/*`;
- CSP для `/tma` в `next.config.ts` или `proxy.ts`;
- `tests/e2e/tma.spec.ts` (через `page.addInitScript` подставляется мок `window.Telegram.WebApp` с `initData`, подписанной тестовым токеном, `themeParams`, `MainButton` и `BackButton`).

- [ ] Тесты:
  - вкладки «Заметка», «Загрузка», «Лента»;
  - сохранение заметки через MainButton появляется в базе знаний;
  - загрузка фото показывает полосу прогресса и потом «Готово»;
  - лента показывает уведомления;
  - пустая заметка — MainButton неактивна;
  - без `window.Telegram` страница показывает «Откройте из Telegram», без ошибок;
  - цвета берутся из `themeParams`.
- [ ] Перенос из `20-miniapp.html`: тёмная и светлая тема Telegram, скелетон. Тесты зелёные. Скриншоты на 390. Коммит.
