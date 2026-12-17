# Этап 2c: база знаний. План реализации

> **Для агентов-исполнителей:** ОБЯЗАТЕЛЬНЫЙ СКИЛЛ: superpowers:subagent-driven-development. Исполнители — `backend` и `frontend` на Sonnet (просьба владельца экономить лимит). Ревью делает оркестратор: lint, typecheck, unit, integration и build. Полный e2e гоняет исполнитель, а не оркестратор.

**Цель:** база знаний владельца в кабинете `/dashboard/knowledge`:
- дерево вложенных страниц;
- блочный редактор в духе Notion (BlockNote core): slash-меню, перетаскивание блоков, чек-листы, код, картинки;
- автосохранение;
- поиск Ctrl/Cmd+K;
- экспорт страницы в Markdown;
- живой виджет «Последние заметки» на главной панели.

**Архитектура:** таблица `pages` в Postgres. Контент — JSON блоков BlockNote. Поиск — Postgres full-text (`russian`) по заголовку и тексту, текст извлекается на сервере при сохранении. Картинки в заметках закрытые: хранятся в Storage под `private/kb/<pageId>/…` и отдаются только владельцу через маршрут с `requireOwner()`, без шифрования (решение: заметки не документы; БД и хранилище и так закрыты).

**Стек:**
- @blocknote/core, @blocknote/react, @blocknote/mantine, @blocknote/server-util 0.58.0 (MPL-2.0; пакеты `xl-*` под GPL не ставить);
- @mantine/core и @mantine/hooks в версии, которую требует @blocknote/mantine (сверить peer-зависимости);
- остальное из 2a и 2b.

API BlockNote сверять по документации blocknotejs.org.

**Спецификация:** макет `design/mockups/13-knowledge.html`, `docs/project/architecture.md` §2.2, планы 2a и 2b.

## Глобальные ограничения
- Всё за `requireOwner()`: страницы, server actions, маршрут картинок. Входные данные проверяются через zod. JSON блоков ограничен по размеру (1 МБ на страницу).
- Тексты интерфейса на русском. BlockNote локализован на ru, если локаль есть; иначе русский словарь slash-меню пишется вручную. Пункты: «Заголовок», «Список», «Цитата», «Код», «Изображение», «Чек-лист», «Страница».
- Визуал как в макете 13, обе темы. Стили Mantine подстраиваются под наши токены, ярко-синих дефолтов Mantine быть не должно. В светлой теме нет #C8FF2E.
- Сохранение без спиннера: надпись «Сохранено в ЧЧ:ММ». Дебаунс 800 мс, при уходе со страницы несохранённое отправляется.
- Удаление страницы с детьми требует подтверждения и удаляет поддерево вместе с картинками в хранилище.
- Mantine не подключается к публичной части: проверить, что бандл главной не вырос.

## На что смотреть при ревью
1. **Циклы в дереве:** перенос страницы в собственного потомка отклоняется. Integration-тест в задаче 1.
2. **Гонка автосохранения:** более старое сохранение не перезаписывает новое (версия или `updated_at` в условии). Integration-тест в задаче 1.
3. **XSS в контенте:** ссылки `javascript:` из вставленного HTML не попадают в DOM как рабочие. E2E в задаче 2.
4. **Поиск по-русски:** «запуска» находит «запуск». Integration-тест в задаче 3.
5. **Размер бандла публичной части** не меняется: сравнение до и после в отчёте задачи 2.

---

### Task 1: данные и серверные действия

**Исполнитель:** backend (Sonnet). **Файлы:** схема `pages` в `src/server/db/schema.ts` и миграция, `src/server/kb.ts`, `tests/integration/kb.test.ts`.

**Интерфейсы:**
- Таблица `pages`: `id uuid`, `parent_id uuid null` (ссылка на себя, on delete cascade), `position int`, `title text`, `icon text null`, `cover text null`, `content jsonb`, `plain text`, `search tsvector` (generated из title и plain, конфигурация `russian`, GIN-индекс), `version int`, `created_at`, `updated_at`.
- Server actions с `requireOwner()`:
  - `listTree()` возвращает `{id, parentId, title, icon, position}[]`;
  - `getPage(id)`;
  - `createPage({parentId, title?})`;
  - `savePage({id, version, title, icon, cover, content})` возвращает `{version, updatedAt}`; при несовпадении версии — `{conflict: true}`;
  - `movePage({id, parentId, position})`;
  - `deletePage(id)`;
  - `searchPages(q)` возвращает `{id, title, snippet}[]` (`ts_headline`);
  - `recentPages(limit)`.
- `extractPlain(blocks)`: чистая функция, текст из блоков для поиска.

- [ ] Тесты:
  - CRUD;
  - перенос в потомка отклоняется;
  - конфликт версии;
  - каскадное удаление;
  - поиск «запуска» находит «Чек-лист запуска»;
  - `extractPlain` на примере блоков (unit);
  - без владельца — отказ.
- [ ] Реализация, миграция. Тесты зелёные. Коммит.

### Task 2: экран и редактор

**Исполнитель:** frontend (Sonnet). **Файлы:**
- `src/app/dashboard/(shell)/knowledge/page.tsx` и `[id]/page.tsx`;
- `src/components/dashboard/knowledge/{Tree.tsx,Editor.tsx,PageHeader.tsx,SaveStatus.tsx}`;
- `src/app/api/kb/images/route.ts` (POST загрузка: PNG, JPG, WebP по сигнатуре, до 4 МБ, перекодирование `sharp` как у работ) и `src/app/api/kb/images/[...path]/route.ts` (GET только владельцу, `Cache-Control: private`);
- `tests/e2e/knowledge.spec.ts`.

- [ ] Тесты:
  - создать страницу и вложенную, ввести текст, через 1 с увидеть «Сохранено», перезагрузить и увидеть текст;
  - `/` открывает меню с русскими пунктами, «Чек-лист» вставляет чек-лист;
  - вставка HTML со ссылкой `javascript:alert(1)` не даёт рабочей ссылки;
  - картинка загружается и видна после перезагрузки;
  - удаление ветки с подтверждением;
  - на 390 дерево открывается шторкой.
- [ ] Реализация по макету 13. Редактор грузится через `next/dynamic` только в кабинете. Тема редактора берётся из наших токенов.
- [ ] Сравнить размер First Load JS у `/ru` до и после. Тесты зелёные. Скриншоты 1440 и 390 в обеих темах. Коммит.

### Task 3: поиск, экспорт, виджет

**Исполнитель:** frontend (Sonnet). **Файлы:**
- `src/components/dashboard/knowledge/SearchDialog.tsx` (Ctrl/Cmd+K, стрелки, Enter);
- `src/app/api/kb/[id]/markdown/route.ts` (`@blocknote/server-util`, `blocksToMarkdownLossy`, `Content-Disposition: attachment`, владелец);
- виджет `recentNotes` на главной панели — живые данные из `recentPages(5)`;
- `tests/e2e/knowledge-search.spec.ts`.

- [ ] Тесты:
  - Ctrl+K, затем «запуск», затем Enter открывает страницу;
  - экспорт отдаёт `.md` с заголовком и пунктами чек-листа;
  - виджет показывает последнюю изменённую страницу;
  - без входа экспорт даёт 401.
- [ ] Реализация. Тесты зелёные. Коммит.
