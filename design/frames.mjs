#!/usr/bin/env node
// Кадры прокрутки: node design/frames.mjs [имя=01-home] [кадров=10]
// Для 1440×900 и 390×844, тёмной и светлой темы снимает вид экрана с равным шагом от верха до низа
// и склеивает в design/screenshots/<имя>[-light]-<ширина>-frames.jpg. Так видны состояния, привязанные к скроллу.
// Попутно печатает FPS (в headless это программный WebGL, цифры занижены).
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = (() => {
  for (const p of [import.meta.url, '/usr/lib/node_modules/']) { try { return createRequire(p)('playwright'); } catch { /* дальше */ } }
  throw new Error('playwright не найден');
})();
const here = dirname(fileURLToPath(import.meta.url));
const name = (process.argv[2] || '01-home').replace(/\.html$/, '');
const N = Number(process.argv[3] || 10);
const url = pathToFileURL(join(here, `mockups/${name}.html`)).href;
const SIZES = [{ name: '1440', w: 1440, h: 900, dpr: 1, cell: 480, cols: 5 }, { name: '390', w: 390, h: 844, dpr: 2, cell: 240, cols: 5 }];

const browser = await chromium.launch();
try {
  for (const theme of ['dark', 'light']) {
    for (const sz of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: sz.w, height: sz.h }, deviceScaleFactor: sz.dpr, colorScheme: theme });
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
      page.on('pageerror', (e) => console.log('pageerror:', e.message));
      await page.goto(url);
      await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => [...document.querySelectorAll('[data-drop]')].every((d) => d.dataset.gl), null, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1200);
      const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 1500 ? requestAnimationFrame(f) : r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
      console.log(`${theme} @${sz.name}: fps ${fps.toFixed(1)}`);
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      const shots = [];
      for (let i = 0; i < N; i++) {
        await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.round((max * i) / (N - 1)));
        await page.waitForTimeout(700);
        shots.push((await page.screenshot({ type: 'jpeg', quality: 80 })).toString('base64'));
      }
      const cellH = Math.round((sz.cell * sz.h) / sz.w);
      const doc = `<!doctype html><meta charset="utf-8"><style>
        body{margin:0;background:#050505;color:#eee;font:600 14px/1 system-ui,sans-serif}
        .g{display:grid;grid-template-columns:repeat(${sz.cols},${sz.cell}px);gap:10px;padding:12px;width:max-content}
        figure{margin:0;display:grid;gap:6px}img{width:${sz.cell}px;height:${cellH}px;display:block;border-radius:6px}</style>
        <div class="g">${shots.map((b, i) => `<figure><img src="data:image/jpeg;base64,${b}"><figcaption>${i + 1}/${N}</figcaption></figure>`).join('')}</div>`;
      const out = await browser.newPage({ deviceScaleFactor: 1 });
      await out.setContent(doc, { waitUntil: 'load' });
      const box = await out.locator('.g').boundingBox();
      await out.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
      const file = join(here, `screenshots/${name}${theme === 'light' ? '-light' : ''}-${sz.name}-frames.jpg`);
      await out.screenshot({ path: file, type: 'jpeg', quality: 82, fullPage: true });
      console.log('кадры:', file);
      await out.close();
      await ctx.close();
    }
  }
} finally { await browser.close(); }
