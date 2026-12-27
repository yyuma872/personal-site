# Личный сайт

Проект ведёт команда агентов из сборки [claude-build-kit](https://github.com/yyuma872/claude-build-kit).

- Главный агент `orchestrator` задан по умолчанию в `.claude/settings.json`, поэтому сессия Claude Code в этой папке сразу стартует им. Локально можно и явно: `claude --agent orchestrator`.
- Вводные, архитектура, смета и отчёты будут в `docs/project/`.
- Правила проекта: `CLAUDE.md`. Работа с несколькими проектами: `docs/multi-project.md`.
- Приложение для компьютера на Rust: `desktop/README.md`.

## Запуск

Нужен Node.js 22 или новее.

```bash
npm ci                 # зависимости строго по package-lock.json
npm run dev            # http://localhost:3000, корень / уводит на /ru или /en
```

### Переменные окружения

Полный список — `docs/project/env.md` (база, вход, хранилище, бот), шаблон — `.env.example`. Локально кладутся в `.env.local` (в git не попадает), на Vercel — в настройки проекта. Публичная часть и тесты читают:

| Переменная | Где | Зачем | Без неё |
|---|---|---|---|
| `NEXT_PUBLIC_TG_USERNAME` | `src/config/site.ts` | username в Telegram без `@` для кнопки заказа `t.me/<username>?text=…` | ссылка ведёт на `t.me/your_username`, в dev — предупреждение в консоли |
| `NEXT_PUBLIC_SITE_URL` | `src/lib/seo.ts` | адрес сайта для canonical, hreflang, `og:image`, `sitemap.xml`, `robots.txt` (например `https://example.kz`) | на Vercel берётся `VERCEL_PROJECT_PRODUCTION_URL`, иначе `http://localhost:3000` |
| `VERCEL_PROJECT_PRODUCTION_URL` | `src/lib/seo.ts` | домен продакшена, ставит сам Vercel | — |
| `NEXT_PUBLIC_E2E` | `src/components/hero/engine.ts` | `1` открывает `window.__particles` для e2e и `design/checks` | API частиц нет (так и должно быть в продакшене) |
| `PORT` | `playwright.config.ts` | порт сервера для e2e, по умолчанию 3000 | — |
| `PW_CHROMIUM_PATH` | `playwright.config.ts` | путь к своему Chromium, если браузер Playwright не скачан | берётся браузер Playwright |
| `CI` | `playwright.config.ts` | в CI: без переиспользования сервера, один повтор упавшего теста | — |

`NEXT_PUBLIC_*` подставляются в код при сборке: после смены значения нужна новая сборка.

### Команды

```bash
npm run lint           # ESLint
npm run typecheck      # tsc --noEmit
npm test               # unit и integration (Vitest); нужен локальный Postgres: npm run db:local
npm run build          # продакшен-сборка; публичные страницы в выводе помечены ● (SSG) или ○ (static)
npm start              # запуск собранного сайта
```

### E2E-тесты (Playwright)

```bash
npx playwright install chromium   # один раз, если браузер не установлен
npm run e2e                       # сам соберёт сайт с NEXT_PUBLIC_E2E=1 и запустит его
PORT=3100 npm run e2e             # если порт 3000 занят
```

Проекты `desktop-1440` и `mobile-390`. Вне CI Playwright переиспользует уже запущенный сервер на `PORT`: если он собран без `NEXT_PUBLIC_E2E=1`, тесты hero упадут — остановите его или выберите другой порт. Сводная проверка качества — `tests/e2e/quality.spec.ts` (консоль, горизонтальный скролл, контраст, отсутствие яркого лайма в светлой теме).
