#!/usr/bin/env node
// Сводная сетка макетов для показа владельцу: по одному кадру 1440×900 и 390×844 (первый экран) на страницу.
// Берёт готовые скриншоты check.mjs (сначала запустить node design/check.mjs).
// node design/overview.mjs → design/screenshots/_overview-dark.jpg и _overview-light.jpg
import { createRequire } from 'node:module';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = (() => {
  for (const p of [import.meta.url, '/usr/lib/node_modules/']) { try { return createRequire(p)('playwright'); } catch { /* дальше */ } }
  throw new Error('playwright не найден');
})();
const shotDir = join(dirname(fileURLToPath(import.meta.url)), 'screenshots');
// Рабочие макеты; архивы концепций (03, 04, 04b) не входят.
const PAGES = [
  ['00-style', 'Стайл-тайл'], ['01-home', 'Главная'], ['02-portfolio', 'Портфолио'], ['05-privacy', 'Политика'],
  ['06-resume', 'Резюме'], ['10-login', 'Вход'], ['11-dashboard', 'Кабинет · главная'], ['12-documents', 'Документы'],
  ['13-knowledge', 'База знаний'], ['14-portfolio-admin', 'Кабинет · портфолио'], ['20-miniapp', 'Mini App'],
];
const THEMES = { dark: { bg: '#0B0C0A', ink: '#F0F2EA', mute: '#A2A698', suffix: '' }, light: { bg: '#F4F1E8', ink: '#15170F', mute: '#555A4B', suffix: '-light' } };

const browser = await chromium.launch();
try {
  for (const [theme, t] of Object.entries(THEMES)) {
    const missing = [];
    const cells = PAGES.map(([name, title]) => {
      const src = (w) => {
        const f = join(shotDir, `${name}${t.suffix}-${w}.png`);
        if (!existsSync(f)) missing.push(f);
        return pathToFileURL(f).href;
      };
      return `<figure><figcaption><b>${name}</b> ${title}</figcaption>
        <div class="pair"><img class="d" src="${src(1440)}"><img class="m" src="${src(390)}"></div></figure>`;
    }).join('');
    if (missing.length) throw new Error(`нет скриншотов:\n${missing.join('\n')}`);
    const html = `<!doctype html><meta charset="utf-8"><style>
      body { margin: 0; padding: 40px; background: ${t.bg}; color: ${t.ink}; font: 15px/1.3 system-ui, sans-serif; }
      h1 { margin: 0 0 28px; font-size: 22px; font-weight: 600; } h1 span { color: ${t.mute}; font-weight: 400; }
      main { display: grid; grid-template-columns: repeat(2, max-content); gap: 36px 48px; }
      figure { margin: 0; } figcaption { margin-bottom: 10px; color: ${t.mute}; } figcaption b { color: ${t.ink}; font-weight: 600; margin-right: 6px; }
      .pair { display: flex; gap: 14px; align-items: flex-start; }
      img { display: block; object-fit: cover; object-position: top; border-radius: 10px; box-shadow: 0 0 0 1px rgba(128,128,128,.35); }
      .d { width: 640px; height: 400px; } .m { width: 184px; height: 398px; }
    </style><h1>Макеты · ${theme === 'dark' ? 'тёмная тема' : 'светлая тема'} <span>первый экран, 1440 и 390</span></h1><main>${cells}</main>`;
    const tmp = join(shotDir, `_overview-${theme}.html`);
    writeFileSync(tmp, html);
    const page = await browser.newPage({ viewport: { width: 1840, height: 900 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    const out = join(shotDir, `_overview-${theme}.jpg`);
    await page.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 82 });
    await page.close();
    unlinkSync(tmp);
    console.log(`сетка: design/screenshots/_overview-${theme}.jpg`);
  }
} finally {
  await browser.close();
}
