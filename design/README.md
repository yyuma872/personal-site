# design/

Макеты страниц для утверждения владельцем. Каждый макет публикуется как claude.ai Artifact.

| Путь | Что это |
|---|---|
| `DESIGN.md` | Дизайн-система: токены, шрифты, движение, скелетон, капсула меню |
| `mockups/_template.html` | Шаблон: importmap, токены `:root`, `#fatal`, `Skeleton`, `useFakeLoad`, `MenuCapsule`, `copy = { ru, en }` |
| `mockups/00-style.html` | Стайл-тайл: палитра, шрифт, кнопки, скелетон, капсула меню, переход, кривые движения |
| `mockups/03-options.html` | Выбор акцента и 3D-объекта hero (three.js), параметры `?accent=&object=&panel=0` |
| `check.mjs` | Проверка макетов в Playwright |
| `options-grid.mjs` | Сетки сравнения акцент × объект для 03-options и замер FPS |
| `screenshots/` | Скриншоты `имя-1440.png` и `имя-390.png`, `deviceScaleFactor: 2`, на всю высоту страницы |

## Новый макет

1. Скопировать `mockups/_template.html` в `mockups/NN-имя.html` (имя начинается с цифры).
2. Менять только блоки `PAGE` (CSS страницы и компонент `Page`). Токены и общие компоненты не трогать; если нужно новое значение, сначала внести его в `DESIGN.md` и шаблон.
3. Добавить обязательные селекторы страницы в `REQUIRED` в `check.mjs`.
4. Запустить проверку.

## Проверка

```bash
node design/check.mjs            # все mockups/[0-9]*.html
node design/check.mjs 00-style   # один макет
```

Для каждого макета на 1440×900 и 390×844, обычный режим и `reducedMotion: 'reduce'`:
- открывает `file://`, ждёт `body[data-ready]` (до 20 с);
- ошибки консоли, `pageerror` и упавшие запросы считаются провалом;
- `#fatal` с текстом считается провалом;
- `scrollWidth <= innerWidth`;
- обязательные селекторы из `REQUIRED[имя]`;
- сохраняет скриншоты (только обычный режим).

Код выхода 0 только если всё прошло. Playwright берётся локально, потом из `/usr/lib/node_modules`, потом из `npm root -g`.

## Ограничения Artifact

- Скрипты только с `https://cdn.jsdelivr.net/npm/...` через importmap и `/+esm`, точные версии: react@19.3.1, react-dom@19.3.1/client, motion@14.14.0/react, htm@3.1.1. Все ESM-сборки ссылаются на один react@19.3.1, копия React одна.
- JSX без сборки не работает: разметка через `htm` (`html\`...\``), Babel standalone не используется.
- Шрифты только Google Fonts, остальное инлайн.
- Без горизонтального скролла на 390.
- Отказ CDN ловится динамическим импортом и `window.onerror` и выводится в `#fatal`, белого экрана нет.
