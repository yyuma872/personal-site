// Проверки 04b-hero-ref: hero по референсу владельца (wordmark, хромовая лента, горизонт, спутники).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { themeTests, settle } from './_theme.mjs';

const shotDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');

export const required = [
  'nav[data-menu-capsule]',
  'html[data-theme]',
  '[data-section=hero] h1 [data-brand]',
  '[data-section=hero] a[href*="02-portfolio"]',
  'a[data-order][href^="https://t.me/"][href*="?text=%D0"]',
  'footer a[href*="05-privacy"]',
  ['[data-ribbon]', 1, 1],
  '[data-ribbon] canvas',
];

// Лента нарисована: при WebGL есть canvas, без него виден статичный SVG.
async function ribbonDrawn(page) {
  await page.waitForFunction(() => document.querySelector('[data-ribbon]')?.dataset.gl, null, { timeout: 15000 }).catch(() => {});
  const s = await page.evaluate(() => {
    const r = document.querySelector('[data-ribbon]');
    return { gl: r?.dataset.gl, canvas: !!r?.querySelector('canvas'), fb: Number(getComputedStyle(r.querySelector('.ribbon-fallback')).opacity) };
  });
  if (!s.gl) return ['лента не ответила (нет data-gl)'];
  if (s.gl === 'ok' && !s.canvas) return ['data-gl=ok, но нет canvas'];
  if (s.gl === 'off' && s.fb < 0.99) return ['WebGL нет, а статичная лента не видна'];
  return [];
}

// Wordmark во всю ширину и лента стоит на буквах (пересекается с h1).
async function composition(page, ctx) {
  const fails = [];
  const r = await page.evaluate(() => {
    const wm = document.querySelector('[data-brand]').getBoundingClientRect();
    const box = document.querySelector('.wm').getBoundingClientRect();
    const rb = document.querySelector('[data-scene-ribbon]')?.getBoundingClientRect();
    const lines = document.querySelectorAll('[data-brand] .wm-line').length;
    return { wmW: wm.width, boxW: box.width, lines, rb: rb && { top: rb.top, bottom: rb.bottom, cx: rb.left + rb.width / 2 }, wmBottom: wm.bottom, wmTop: wm.top, vw: innerWidth };
  });
  if (r.wmW < r.boxW * 0.9) fails.push(`wordmark не во всю ширину: ${r.wmW.toFixed(0)} из ${r.boxW.toFixed(0)} px`);
  const want = 1; // DEPLOY короткий — одна строка и на 390
  if (r.lines !== want) fails.push(`wordmark: строк ${r.lines}, нужно ${want}`);
  if (!r.rb) fails.push('нет ленты в сцене');
  else {
    if (!(r.rb.top < r.wmBottom && r.rb.bottom > r.wmBottom)) fails.push(`лента не стоит на буквах (лента ${r.rb.top.toFixed(0)}–${r.rb.bottom.toFixed(0)}, низ wordmark ${r.wmBottom.toFixed(0)})`);
    if (Math.abs(r.rb.cx - r.vw / 2) > 4) fails.push(`лента не по центру: ${r.rb.cx.toFixed(0)} при ширине ${r.vw}`);
  }
  return fails;
}

const scrollTo = async (page, sel, frac) => {
  await page.evaluate(([s, f]) => {
    if (s === 'top') { window.scrollTo({ top: 0, behavior: 'instant' }); return; }
    const el = document.querySelector(s);
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + f * el.offsetHeight, behavior: 'instant' });
  }, [sel, frac]);
  await page.waitForTimeout(500);
};
const ribbonState = (page) => page.evaluate(() => {
  const w = document.querySelector('[data-scene-ribbon]');
  const r = w.getBoundingClientRect();
  return { w: r.width, top: r.top, op: Number(getComputedStyle(w).opacity), vh: innerHeight };
});

// Хореография: на буквах → растёт и уходит в фон «Что я делаю» → исчезает у работ → возвращается у заказа.
async function choreography(page) {
  const fails = [];
  await scrollTo(page, 'top', 0); const hero = await ribbonState(page);
  await scrollTo(page, '[data-section=about]', 0.15); const about = await ribbonState(page);
  await scrollTo(page, '[data-section=works]', 0.4); const works = await ribbonState(page);
  await scrollTo(page, '[data-section=cta]', 0.6); const cta = await ribbonState(page);
  if (!(about.w > hero.w * 1.6)) fails.push(`в «Что я делаю» лента не выросла: ${hero.w.toFixed(0)} → ${about.w.toFixed(0)} px`);
  if (!(about.op < 0.6 && about.op > 0.1)) fails.push(`в «Что я делаю» лента должна стать фоном (прозрачность ${about.op.toFixed(2)})`);
  if (!(works.op < 0.05)) fails.push(`у работ лента не ушла (прозрачность ${works.op.toFixed(2)})`);
  if (!(cta.op > 0.6 && cta.top < cta.vh)) fails.push(`у заказа лента не вернулась (прозрачность ${cta.op.toFixed(2)}, top ${cta.top.toFixed(0)})`);
  await scrollTo(page, 'top', 0);
  return fails;
}

// Кадры: старт, середина скролла, финал — в один jpg рядом.
async function frames(page, ctx, suffix = '') {
  const shots = [];
  for (const [sel, f] of [['top', 0], ['[data-section=about]', 0.15], ['[data-section=cta]', 0.6]]) {
    await scrollTo(page, sel, f);
    await page.waitForTimeout(400);
    shots.push((await page.screenshot({ type: 'jpeg', quality: 82 })).toString('base64'));
  }
  await scrollTo(page, 'top', 0);
  const { width: w, height: h } = ctx.vp;
  const gap = 16;
  const st = await ctx.open({ viewport: { width: w * 3 + gap * 4, height: h + gap * 2 }, deviceScaleFactor: ctx.vp.name === '390' ? 2 : 1, colorScheme: 'dark' });
  try {
    await st.page.setContent(`<body style="margin:0;background:#2a2b27;display:flex;gap:${gap}px;padding:${gap}px">${shots.map((b) => `<img style="width:${w}px;height:${h}px" src="data:image/jpeg;base64,${b}">`).join('')}</body>`);
    await st.page.waitForTimeout(200);
    await st.page.screenshot({ path: join(shotDir, `${ctx.name}${suffix}-${ctx.vp.name}.jpg`), type: 'jpeg', quality: 84 });
  } finally { await st.close(); }
  return [];
}

async function lightFrames(page, ctx) {
  const lp = await ctx.open({ colorScheme: 'light' });
  try {
    await lp.page.goto(ctx.url, { waitUntil: 'load' });
    await lp.page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 });
    await lp.page.waitForFunction(() => document.querySelector('[data-ribbon]')?.dataset.gl, null, { timeout: 15000 }).catch(() => {});
    await lp.page.waitForTimeout(900);
    await frames(lp.page, ctx, '-light');
    return lp.errors.map((e) => `светлая тема: ${e}`);
  } finally { await lp.close(); }
}

export async function test(page, ctx) {
  const fails = [...(await ribbonDrawn(page))];
  if (ctx.reduced) return fails;
  await settle(page);
  for (const t of [composition, choreography, frames, lightFrames, themeTests]) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
