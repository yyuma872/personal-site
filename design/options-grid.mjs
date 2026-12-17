#!/usr/bin/env node
// Сетки сравнения для 03-options: акцент × объект, 12 кадров hero.
// node design/options-grid.mjs → design/screenshots/03-options-grid-1440.jpg и 03-options-grid-390.jpg
// Попутно меряет FPS каждого объекта (в headless это программный WebGL, цифры занижены).
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = (() => {
  for (const p of [import.meta.url, '/usr/lib/node_modules/']) { try { return createRequire(p)('playwright'); } catch {} }
  throw new Error('playwright не найден');
})();
const here = dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(join(here, 'mockups/03-options.html')).href;
const ACCENTS = [['ember', 'Обсидиан и окалина'], ['volt', 'Графит и разряд'], ['acid', 'Асфальт и кислота'], ['carmine', 'Сажа и кармин']];
const OBJECTS = [['metal', 'Ртуть'], ['glass', 'Стекло'], ['swarm', 'Рой']];
const SIZES = [{ name: '1440', w: 1440, h: 900, dpr: 1, cell: 600 }, { name: '390', w: 390, h: 844, dpr: 2, cell: 300 }];

const browser = await chromium.launch();
try {
  for (const sz of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: sz.w, height: sz.h }, deviceScaleFactor: sz.dpr });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
    const shots = {};
    for (const [a] of ACCENTS) {
      for (const [o] of OBJECTS) {
        await page.goto(`${url}?accent=${a}&object=${o}&panel=0`);
        await page.waitForSelector(`[data-stage][data-object="${o}"][data-gl="ok"]`, { state: 'attached', timeout: 30000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(3200); // рой собирается 2.6 с
        if (a === 'ember') {
          const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
          console.log(`fps @${sz.name} ${o}: ${fps.toFixed(1)}`);
        }
        shots[`${a}/${o}`] = (await page.screenshot({ type: 'jpeg', quality: 82 })).toString('base64');
      }
    }
    const cellH = Math.round(sz.cell * sz.h / sz.w);
    const cells = ACCENTS.map(([a, an]) => `<div class="rl">${an}</div>` + OBJECTS.map(([o]) => `<img src="data:image/jpeg;base64,${shots[`${a}/${o}`]}">`).join('')).join('');
    const doc = `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;background:#050505;color:#eee;font:600 18px/1.2 system-ui,sans-serif}
      .g{display:grid;grid-template-columns:160px repeat(3,${sz.cell}px);gap:12px;padding:16px;width:max-content}
      .cl,.rl{display:flex;align-items:center}.cl{justify-content:center;height:28px}
      img{width:${sz.cell}px;height:${cellH}px;display:block;border-radius:6px}</style>
      <div class="g"><div></div>${OBJECTS.map(([, on]) => `<div class="cl">${on}</div>`).join('')}${cells}</div>`;
    const out = await browser.newPage({ deviceScaleFactor: 1 });
    await out.setContent(doc, { waitUntil: 'load' });
    const box = await out.locator('.g').boundingBox();
    await out.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    const file = join(here, `screenshots/03-options-grid-${sz.name}.jpg`);
    await out.screenshot({ path: file, type: 'jpeg', quality: 85, fullPage: true });
    console.log('сетка:', file);
    await out.close();
    await ctx.close();
  }
} finally { await browser.close(); }
