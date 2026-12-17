# Этап 2a: основа Next.js и публичный сайт. План реализации

> **Для агентов-исполнителей:** ОБЯЗАТЕЛЬНЫЙ СКИЛЛ: superpowers:subagent-driven-development. Исполнитель — агент `frontend`, ревью делает оркестратор. Шаги отмечаются чекбоксами (`- [ ]`).

**Цель:** рабочий Next.js-проект с публичной частью сайта по утверждённым макетам: главная с DEPLOY из частиц, портфолио, резюме, политика. Ru и en, обе темы, тесты и CI. Без БД и внешних аккаунтов.

**Архитектура:** Next.js 16, App Router, TypeScript strict. Публичные страницы статические, маршрут `/[locale]/…`. Переводы через next-intl, контент (работы, резюме) — типизированные файлы в `src/content/`; в 2b их заменит БД. Визуал переносится из `design/mockups/*.html` в React-компоненты без изменения поведения.

**Стек:** next 16.5.1, react 19.3.1, motion 15.0.2, three 0.187.0, next-intl 4.17.2, vitest 5.1.2, @playwright/test 1.63.0 (версия совпадает с предустановленным браузером). Node 22. Версии проверены по npm 2026-12-13, API проверять по документации (context7).

**Спецификация:** `docs/project/brief.md` (все раунды ревью), `docs/project/architecture.md` (вариант 3, §2.1), `design/DESIGN.md`, утверждённые макеты `design/mockups/01-home.html`, `02-portfolio.html`, `05-privacy.html`, `06-resume.html`.

## Глобальные ограничения
- Визуал и поведение берутся из утверждённых макетов, без редизайна. Токены — из `DESIGN.md`. Тёмная тема по умолчанию «как в системе». В светлой теме весь акцент — тёмный лайм #486400, яркий #C8FF2E не используется.
- Загрузка показывается только скелетоном (`loading.tsx`, `Suspense`), спиннеров нет.
- `prefers-reduced-motion` отключает разлёт частиц и перетекания.
- Публичная часть на ru и en; добавить `kk` должно быть можно одним файлом сообщений.
- Заказ: `https://t.me/${NEXT_PUBLIC_TG_USERNAME}?text=${encodeURIComponent(orderText)}`. Форм нет.
- Wordmark `DEPLOY`. Монограмма — константа `MONOGRAM` в одном месте (`src/config/site.ts`).
- Никаких секретов в репозитории. Переменные окружения описываются в `.env.example`.
- Защита фона от обёрток (`html:root`, `#root`) не нужна: это не Artifact.
- Коммиты разрешены, работа идёт в ветке `claude/personal-site-brief`.

## На что смотреть при ревью
1. **Гидрация темы:** без вспышки неверной темы при первой загрузке и после перезагрузки. Inline-скрипт в `<head>`, `suppressHydrationWarning` на `<html>`. Тест в задаче 2.
2. **Кириллица в ссылке заказа** для ru и en: href содержит `?text=%D0` для ru. Юнит-тест в задаче 3.
3. **Без WebGL** вместо частиц показывается текстовый DEPLOY, ошибок в консоли нет. E2E в задаче 4.
4. **390 px:** нет горизонтального скролла на всех страницах. E2E в задаче 8.
5. **Неизвестная локаль** (`/de`) даёт 404, корень `/` редиректит на локаль браузера, по умолчанию на ru. E2E в задаче 2.

---

### Task 1: каркас проекта, качество и CI

**Файлы:** `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`, `.env.example`, `src/app/layout.tsx`, `src/app/page.tsx` (временный), `tests/unit/smoke.test.ts`, `tests/e2e/smoke.spec.ts`. В `.gitignore` добавить `.next/`, `node_modules/`, `.env*` (кроме `.env.example`), `playwright-report/`, `test-results/`.

**Интерфейсы:** npm-скрипты `dev`, `build`, `start`, `lint`, `typecheck`, `test` (vitest), `e2e` (playwright, `--trace off`).

- [ ] Шаг 1. Создать проект на Next 16.5.1 с TS strict, без Tailwind (CSS-модули и глобальные токены). Зависимости поставить с точными версиями из «Стека».
- [ ] Шаг 2. Написать `smoke.test.ts` (1 + 1) и `smoke.spec.ts` (страница `/` отвечает 200, консоль чистая). Запустить и убедиться, что e2e падает без страницы.
- [ ] Шаг 3. Временная страница, `playwright.config.ts` с `webServer: npm run build && npm start`, проектами `desktop-1440` и `mobile-390`.
- [ ] Шаг 4. CI: lint, typecheck, test, build, e2e на push. Локально прогнать все скрипты, нужен зелёный результат.
- [ ] Шаг 5. Коммит.

### Task 2: токены, шрифты, тема, локали

**Файлы:** `src/styles/tokens.css`, `src/styles/globals.css`, `src/app/[locale]/layout.tsx`, `src/i18n/{routing.ts,request.ts}`, `src/proxy.ts` (или `middleware.ts`, по документации Next 16), `messages/{ru,en}.json`, `src/components/theme/{ThemeScript.tsx,ThemeSwitch.tsx,useTheme.ts}`, `tests/unit/theme.test.ts`, `tests/e2e/theme-locale.spec.ts`.

**Интерфейсы:** `useTheme(): { mode: 'system'|'dark'|'light'; resolved: 'dark'|'light'; setMode(m) }`. Ключ `localStorage` — `theme`, все обращения в try/catch. Атрибут `data-theme` на `<html>`.

- [ ] Шаг 1. Тесты:
  - режим `system` следует `prefers-color-scheme`;
  - выбор сохраняется после перезагрузки;
  - в светлой теме у кнопки заказа фон #486400;
  - `/de` даёт 404, `/` редиректит на `/ru`.
  Убедиться, что падают.
- [ ] Шаг 2. Перенести токены обеих тем из `DESIGN.md` и `01-home.html`. Шрифты Unbounded, Onest, Cormorant Garamond, JetBrains Mono подключить через `next/font/google` с `subsets: ['latin','cyrillic']`.
- [ ] Шаг 3. next-intl с `locales: ['ru','en']`, `defaultLocale: 'ru'`. Тексты публичных страниц перенести из объектов `copy` макетов в `messages/*.json`.
- [ ] Шаг 4. Тесты зелёные. Коммит.

### Task 3: оболочка — капсула, меню, кнопка заказа, футер, скелетон

**Файлы:** `src/components/shell/{MenuCapsule.tsx,MenuOverlay.tsx,LangSwitch.tsx,OrderButton.tsx,Footer.tsx}`, `src/lib/order-link.ts`, `src/config/site.ts`, `src/app/[locale]/loading.tsx`, `tests/unit/order-link.test.ts`, `tests/e2e/shell.spec.ts`.

**Интерфейсы:** `buildOrderLink(username: string, text: string): string`. Константы `site.ts`: `MONOGRAM`, `BRAND = 'DEPLOY'`, `tgUsername` (из `NEXT_PUBLIC_TG_USERNAME`). `trackOrderClick(): void` — пока заглушка без сети, в 2b станет вызовом API.

- [ ] Шаг 1. Тесты:
  - `buildOrderLink('me', 'Привет\nмир')` возвращает `https://t.me/me?text=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82%0A%D0%BC%D0%B8%D1%80`;
  - E2E: Enter открывает меню, Escape закрывает его и возвращает фокус;
  - в меню пункты `[Главная] [Портфолио] [Резюме]`, RU/EN и тема;
  - на 390 капсула скрывается, когда CTA заказа в нижних 88 px.
- [ ] Шаг 2. Перенести компоненты из `01-home.html` (капсула стиля 04b, моноширинные подписи). Скелетон — общий компонент `Skeleton` по форме контента.
- [ ] Шаг 3. Тесты зелёные. Коммит.

### Task 4: hero — DEPLOY из частиц

**Файлы:** `src/components/hero/{Hero.tsx,ParticleWordmark.tsx,particles.ts,Satellites.tsx,Horizon.tsx}`, `tests/unit/particles.test.ts`, `tests/e2e/hero.spec.ts`.

**Интерфейсы:** `sampleWordPoints(text: string, font: string, width: number, count: number): Float32Array`. `ParticleWordmark` — клиентский компонент, грузится через `next/dynamic` с `ssr: false`; на сервере рендерится текстовый DEPLOY (он же фолбэк).

- [ ] Шаг 1. Тесты:
  - `sampleWordPoints` возвращает ровно `count*3` чисел, все точки внутри габаритов текста;
  - E2E: `canvas` есть; при отключённом WebGL виден текст DEPLOY без ошибок консоли;
  - под reduced-motion после загрузки частицы не двигаются (два снимка буфера равны);
  - частиц на 390 меньше, чем на 1440.
- [ ] Шаг 2. Перенести код частиц, шейдер, пружину, отталкивание, хореографию скролла и цвета из токенов темы из `01-home.html`. three 0.187.0: API сверить по документации.
- [ ] Шаг 3. Пауза рендера вне экрана, `devicePixelRatio` не больше 2, очистка WebGL при размонтировании.
- [ ] Шаг 4. Тесты зелёные. Коммит.

### Task 5: секции главной

**Файлы:** `src/app/[locale]/page.tsx`, `src/components/home/{About.tsx,Services.tsx,WorksTeaser.tsx,OrderSection.tsx}`, `src/content/works.ts`, `tests/e2e/home.spec.ts`.

**Интерфейсы:** `type Work = { id: string; title: Record<Locale,string>; type: 'web'|'bot'|'app'|'panel'; summary: Record<Locale,string>; cover: string; year: number; stack: string[]; link?: string; showOnSite: boolean }`. `getWorks(locale): Work[]` фильтрует `showOnSite`. В 2b реализация уйдёт в БД, сигнатура останется.

- [ ] Шаг 1. E2E:
  - порядок секций hero → about → services → works → order;
  - тизер ведёт на `/[locale]/portfolio`;
  - облако частиц гаснет у работ и собирается у заказа (по атрибуту состояния сцены, как в `design/checks/01-home.mjs`).
- [ ] Шаг 2. Перенести разметку и анимации появления из макета. Заглушки работ из `02-portfolio.html` положить в `works.ts`.
- [ ] Шаг 3. Тесты зелёные. Коммит.

### Task 6: портфолио

**Файлы:** `src/app/[locale]/portfolio/page.tsx`, `src/components/portfolio/{WorksGrid.tsx,WorkFilter.tsx,WorkStory.tsx}`, `tests/e2e/portfolio.spec.ts`.

- [ ] Шаг 1. E2E:
  - фильтр по хэшам `#web`, `#bot`, `#app`;
  - клик по работе открывает историю (layout-анимация), Escape её закрывает;
  - работ не меньше 6.
- [ ] Шаг 2. Перенести из `02-portfolio.html`. Тесты зелёные. Коммит.

### Task 7: резюме и политика

**Файлы:** `src/app/[locale]/resume/page.tsx`, `src/app/[locale]/privacy/page.tsx`, `src/content/{resume.ts,privacy.ts}`, `public/files/.gitkeep`, `tests/e2e/resume-privacy.spec.ts`.

**Интерфейсы:** `resume.ts` — стек как утверждён (react, typescript, next.js, css / node.js, postgres, rest api / bot api, webapp sdk / linux, nginx, git). Ссылка PDF `/files/resume-ru.pdf` (файл положит владелец). В 2b ссылка пойдёт из «Документов» с пометкой «на сайте».

- [ ] Шаг 1. E2E:
  - у резюме ссылка PDF и ссылка в Telegram с `?text=`;
  - у политики есть `h1` и пометка «Черновик»;
  - en-версии открываются.
- [ ] Шаг 2. Перенести из `06-resume.html` и `05-privacy.html`. Тесты зелёные. Коммит.

### Task 8: общие проверки качества и метаданные

**Файлы:** `tests/e2e/quality.spec.ts`, `src/app/[locale]/{opengraph-image.tsx}`, `src/app/{robots.ts,sitemap.ts}`, `README.md` (раздел «Запуск»).

- [ ] Шаг 1. E2E по всем публичным маршрутам × 2 локали × 2 вьюпорта × 2 темы:
  - консоль без ошибок;
  - `scrollWidth <= innerWidth`;
  - контраст основного текста не ниже 4.5:1;
  - в светлой теме нет #C8FF2E.
- [ ] Шаг 2. Метаданные:
  - `generateMetadata` с `alternates.languages`;
  - sitemap с ru и en;
  - robots закрывает `/dashboard` и `/api`.
- [ ] Шаг 3. `npm run build`: убедиться, что маршруты публичных страниц статические (○ или ● в выводе сборки).
- [ ] Шаг 4. Скриншоты 1440 и 390 обеих тем: `docs/project/screenshots/2a/`.
- [ ] Шаг 5. Все тесты зелёные. Коммит.
