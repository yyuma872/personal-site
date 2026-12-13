# Шрифты для картинок Open Graph и apple-icon

`ImageResponse` (next/og) не видит шрифты next/font, поэтому TTF лежат здесь и читаются при сборке (`src/lib/og.tsx`).

- `Unbounded-Bold.subset.ttf` — Unbounded 700, Google Fonts, лицензия `OFL-Unbounded.txt`.
- `JetBrainsMono-Medium.subset.ttf` — JetBrains Mono 500, Google Fonts, лицензия `OFL-JetBrainsMono.txt`.

Подмножество: латиница ASCII, русская кириллица, `· — – « » ’ “ ” … → №` (параметр `text=` Google Fonts CSS API).
Для казахских букв (ә ғ қ ң ө ұ ү һ і) подмножество нужно скачать заново.
