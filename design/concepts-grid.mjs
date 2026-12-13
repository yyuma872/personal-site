#!/usr/bin/env node
// Сетка сравнения для 04-hero-concepts: столбцы — три концепции (имя и строка идеи),
// строки — старт и середина скролла в тёмной теме, старт в светлой.
// node design/concepts-grid.mjs → design/screenshots/04-hero-concepts-1440.jpg и 04-hero-concepts-390.jpg
// Попутно меряет FPS каждой концепции (в headless это программный WebGL, цифры занижены).
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = (() => {
  for (const p of [import.meta.url, '/usr/lib/node_modules/']) { try { return createRequire(p)('playwright'); } catch { /* дальше */ } }
  throw new Error('playwright не найден');
})();
const here = dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(join(here, 'mockups/04-hero-concepts.html')).href;
const CONCEPTS = [
  ['glyph', 'Глиф', 'Слово «вручную» — 3D-объект, рассыпается на буквы'],
  ['workshop', 'Мастерская', 'Сайт, Mini App и бот парят сквозь заголовок'],
  ['liquid', 'Жидкий лайм', 'Заголовок — окно в жидкость, её мешает курсор'],
];
const ROWS = [['dark', 0, 'Старт · тёмная'], ['dark', 0.75, 'Середина скролла · тёмная'], ['light', 0, 'Старт · светлая']];
const SIZES = [{ name: '1440', w: 1440, h: 900, dpr: 1, cell: 560 }, { name: '390', w: 390, h: 844, dpr: 2, cell: 280 }];

const browser = await chromium.launch();
try {
  for (const sz of SIZES) {
    const shots = {};
    for (const [theme, scroll] of ROWS) {
      const ctx = await browser.newContext({ viewport: { width: sz.w, height: sz.h }, deviceScaleFactor: sz.dpr, colorScheme: theme });
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
      page.on('pageerror', (e) => console.log('pageerror:', e.message));
      for (const [id] of CONCEPTS) {
        await page.goto(`${url}?concept=${id}&panel=0`);
        await page.waitForSelector(`[data-stage][data-concept="${id}"][data-gl]`, { state: 'attached', timeout: 30000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(2600); // сборка «Мастерской» и появление сцены
        if (scroll) {
          await page.evaluate((f) => window.scrollTo({ top: innerHeight * f, behavior: 'instant' }), scroll);
          await page.waitForTimeout(1400);
        } else if (theme === 'dark') {
          const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
          console.log(`fps @${sz.name} ${id}: ${fps.toFixed(1)}`);
        }
        shots[`${theme}/${scroll}/${id}`] = (await page.screenshot({ type: 'jpeg', quality: 82 })).toString('base64');
      }
      await ctx.close();
    }
    const cellH = Math.round((sz.cell * sz.h) / sz.w);
    const head = CONCEPTS.map(([, n, idea]) => `<div class="cl"><b>${n}</b><span>${idea}</span></div>`).join('');
    const rows = ROWS.map(([th, sc, label]) => `<div class="rl">${label}</div>` + CONCEPTS.map(([id]) => `<img src="data:image/jpeg;base64,${shots[`${th}/${sc}/${id}`]}">`).join('')).join('');
    const doc = `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;background:#050505;color:#eee;font:500 15px/1.35 system-ui,sans-serif}
      .g{display:grid;grid-template-columns:150px repeat(3,${sz.cell}px);gap:12px;padding:16px;width:max-content}
      .cl{display:grid;gap:4px;align-content:end;padding-bottom:4px}.cl b{font-size:19px}.cl span{color:#a2a698}
      .rl{display:flex;align-items:center;font-weight:600}
      img{width:${sz.cell}px;height:${cellH}px;display:block;border-radius:6px}</style>
      <div class="g"><div></div>${head}${rows}</div>`;
    const out = await browser.newPage({ deviceScaleFactor: 1 });
    await out.setContent(doc, { waitUntil: 'load' });
    const box = await out.locator('.g').boundingBox();
    await out.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    const file = join(here, `screenshots/04-hero-concepts-${sz.name}.jpg`);
    await out.screenshot({ path: file, type: 'jpeg', quality: 85, fullPage: true });
    console.log('сетка:', file);
    await out.close();
  }
} finally { await browser.close(); }
