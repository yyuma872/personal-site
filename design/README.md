# design/

Макеты страниц для утверждения владельцем. Каждый макет публикуется как claude.ai Artifact.

| Путь | Что это |
|---|---|
| `DESIGN.md` | Дизайн-система: токены обеих тем, тема, объект «Ртуть», шрифты, движение, скелетон, капсула меню |
| `mockups/_template.html` | Шаблон: importmap, токены обеих тем, inline-скрипт темы, `#fatal`, `Skeleton`, `useFakeLoad`, `useTheme`, `ThemeSwitch`, `LangSwitch`, `OrderButton`, `MenuCapsule`, `copy = { ru, en }` |
| `mockups/00-style.html` | Стайл-тайл: палитра, шрифт, кнопки, скелетон, капсула меню, переход, кривые движения |
| `mockups/03-options.html` | Архив выбора акцента и 3D-объекта hero (three.js), параметры `?accent=&object=&panel=0`. Не менять |
| `check.mjs` | Проверка макетов в Playwright |
| `checks/<имя>.mjs` | Обязательные селекторы и тесты одной страницы; `checks/_theme.mjs` — общие тесты темы и контраста |
| `frames.mjs` | Кадры прокрутки `screenshots/<имя>[-light]-<ширина>-frames.jpg` для тёмной и светлой темы |
| `options-grid.mjs` | Сетки сравнения акцент × объект для 03-options и замер FPS |
| `overview.mjs` | Сводные сетки `screenshots/_overview-{dark,light}.jpg`: первый экран 1440 и 390 каждой рабочей страницы (после `check.mjs`) |
| `screenshots/` | Скриншоты `имя-1440.png` и `имя-390.png`, `deviceScaleFactor: 2`, на всю высоту страницы |

## Новый макет

1. Скопировать `mockups/_template.html` в `mockups/NN-имя.html` (имя начинается с цифры).
2. Менять только блоки `PAGE` (CSS страницы и компонент `Page`). Токены и общие компоненты не трогать; если нужно новое значение, сначала внести его в `DESIGN.md` и шаблон.
3. Создать `checks/NN-имя.mjs`: `export const required = [...]` и `export async function test(page, ctx)`. Для страниц с меню вызвать `themeTests(page, ctx)` из `checks/_theme.mjs`. Общий `check.mjs` не трогать.
4. Запустить проверку.

## Проверка

```bash
node design/check.mjs            # все mockups/[0-9]*.html
node design/check.mjs 00-style   # один макет
node design/frames.mjs 01-home   # кадры прокрутки, обе темы
node design/overview.mjs         # сводные сетки обеих тем из скриншотов check.mjs
```

Для каждого макета на 1440×900 и 390×844, обычный режим и `reducedMotion: 'reduce'`:
- отдаёт макеты своим статическим сервером на `http://127.0.0.1:<порт>` (не `file://`: там Chromium иногда теряет `localStorage` при перезагрузке, тест темы «плавал»), ждёт `body[data-ready]` (до 20 с);
- ошибки консоли, `pageerror` и упавшие запросы считаются провалом;
- `#fatal` с текстом считается провалом;
- `scrollWidth <= innerWidth`;
- обязательные селекторы `required` и тесты `test` из `checks/<имя>.mjs` (файла нет — провал);
- основные прогоны идут с `colorScheme: 'dark'`; тесты темы снимают светлую тему в `screenshots/<имя>-light-<ширина>.png`;
- сохраняет скриншоты (только обычный режим).

Код выхода 0 только если всё прошло. Playwright берётся локально, потом из `/usr/lib/node_modules`, потом из `npm root -g`.

## Ограничения Artifact

- Скрипты только с `https://cdn.jsdelivr.net/npm/...` через importmap и `/+esm`, точные версии: react@19.3.1, react-dom@19.3.1/client, motion@14.14.0/react, htm@3.1.1. Все ESM-сборки ссылаются на один react@19.3.1, копия React одна.
- JSX без сборки не работает: разметка через `htm` (`html\`...\``), Babel standalone не используется.
- Шрифты только Google Fonts, остальное инлайн.
- Без горизонтального скролла на 390.
- Отказ CDN ловится динамическим импортом и `window.onerror` и выводится в `#fatal`, белого экрана нет.
