// Проверки 04b-hero-ref: hero по референсу владельца (wordmark DEPLOY из облака частиц, горизонт, спутники).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { themeTests, settle } from './_theme.mjs';

const shotDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');

export const required = [
  'nav[data-menu-capsule]',
  'html[data-theme]',
  '[data-section=hero] h1 [data-brand][aria-label="DEPLOY"]',
  '[data-section=hero] a[href*="02-portfolio"]',
  'a[data-order][href^="https://t.me/"][href*="?text=%D0"]',
  'footer a[href*="05-privacy"]',
  ['[data-scene-particles]', 1, 1],
  ['[data-cta-word]', 1, 1],
];

const P = (page, fn, arg) => page.evaluate(fn, arg);
const waitGl = (page) => page.waitForFunction(() => document.querySelector('[data-scene-particles]')?.dataset.gl, null, { timeout: 15000 }).catch(() => {});
const waitIntro = (page) => page.waitForFunction(() => window.__particles?.state().introDone, null, { timeout: 15000 }).catch(() => {});

// Облако нарисовано: при WebGL есть canvas и частицы, без него виден текстовый wordmark.
async function particlesDrawn(page, ctx) {
  await waitGl(page);
  const s = await P(page, () => {
    const h = document.querySelector('[data-scene-particles]');
    return { gl: h?.dataset.gl, canvas: !!h?.querySelector('canvas'), n: window.__particles?.count || 0,
      color: getComputedStyle(document.querySelector('[data-brand] .wm-line')).color, flag: document.documentElement.dataset.particles };
  });
  if (!s.gl) return ['облако не ответило (нет data-gl)'];
  if (s.gl === 'off') return s.color.endsWith(', 0)') || s.color === 'transparent' ? ['WebGL нет, а текстовый wordmark прозрачный'] : [];
  const fails = [];
  if (!s.canvas) fails.push('data-gl=ok, но нет canvas');
  const [lo, hi] = ctx.vp.width >= 1100 ? [6000, 12000] : [3000, 5000];
  if (s.n < lo || s.n > hi) fails.push(`частиц ${s.n}, нужно ${lo}–${hi}`);
  if (s.flag !== 'on') fails.push(`html[data-particles] = ${s.flag}, нужно on`);
  return fails;
}

const geom = (page) => P(page, () => {
  const wm = document.querySelector('[data-brand] .wm-line').getBoundingClientRect();
  const box = document.querySelector('.wm').getBoundingClientRect();
  const ft = document.querySelector('.site-footer').getBoundingClientRect();
  return { wm: { left: wm.left, right: wm.right, top: wm.top, bottom: wm.bottom }, boxW: box.width, footerTop: ft.top,
    bb: window.__particles.bbox(), st: window.__particles.state(), vw: innerWidth, vh: innerHeight };
});

// Слово из частиц во всю ширину, по центру, на месте wordmark; одна строка.
async function composition(page) {
  const fails = [];
  await waitIntro(page);
  const g = await geom(page);
  const lines = await P(page, () => document.querySelectorAll('[data-brand] .wm-line').length);
  if (lines !== 1) fails.push(`wordmark: строк ${lines}, нужна 1`);
  const w = g.bb.right - g.bb.left, cx = (g.bb.left + g.bb.right) / 2;
  if (w < g.boxW * 0.9) fails.push(`облако не во всю ширину: ${w.toFixed(0)} из ${g.boxW.toFixed(0)} px`);
  if (Math.abs(cx - g.vw / 2) > g.vw * 0.02) fails.push(`облако не по центру: ${cx.toFixed(0)} при ширине ${g.vw}`);
  const tol = (g.wm.bottom - g.wm.top) * 0.15;
  if (!(g.bb.top >= g.wm.top - tol && g.bb.bottom <= g.wm.bottom + tol)) fails.push(`облако не на месте wordmark (${g.bb.top.toFixed(0)}–${g.bb.bottom.toFixed(0)}, wordmark ${g.wm.top.toFixed(0)}–${g.wm.bottom.toFixed(0)})`);
  if (!(g.st.introMs >= 1400 && g.st.introMs <= 2600)) fails.push(`сборка слова ${g.st.introMs} мс, нужно 1500–2500`);
  // Спутники подтянуты к слову: между низом слова и спутниками не больше 40% высоты экрана.
  const satTop = await P(page, () => document.querySelector('.sats').getBoundingClientRect().top);
  if (satTop - g.wm.bottom > g.vh * 0.4) fails.push(`пустота между словом и спутниками ${Math.round(satTop - g.wm.bottom)} px`);
  return fails;
}

// Курсор посреди слова раздвигает частицы, после ухода пружина возвращает их. Кадр «курсор посреди слова» на 1440.
async function pointer(page, ctx) {
  const fails = [];
  const g = await geom(page);
  const x = (g.wm.left + g.wm.right) / 2, y = (g.wm.top + g.wm.bottom) / 2;
  await page.mouse.move(x - 200, y);
  await page.mouse.move(x, y, { steps: 8 });
  await page.waitForTimeout(450);
  const moved = await P(page, () => window.__particles.displaced(6));
  if (moved < 40) fails.push(`курсор посреди слова сдвинул всего ${moved} частиц`);
  if (ctx.vp.name === '1440') await page.screenshot({ path: join(shotDir, `${ctx.name}-cursor-1440.jpg`), type: 'jpeg', quality: 86 });
  await page.mouse.move(4, ctx.vp.height - 4);
  await page.waitForTimeout(1500);
  const back = await P(page, () => window.__particles.displaced(6));
  if (back > moved * 0.2 + 10) fails.push(`после ухода курсора не вернулись ${back} частиц`);
  return fails;
}

const scrollTo = async (page, sel, frac) => {
  await page.evaluate(([s, f]) => {
    if (s === 'top') { window.scrollTo({ top: 0, behavior: 'instant' }); return; }
    const el = document.querySelector(s);
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + f * el.offsetHeight, behavior: 'instant' });
  }, [sel, frac]);
  await page.waitForTimeout(1300);
};

// Хореография: слово в hero → облако в фоне «Собираю продукт» → гаснет у работ (рендер на паузе) → у заказа снова DEPLOY.
async function choreography(page, ctx) {
  const fails = [];
  await scrollTo(page, 'top', 0); const hero = await geom(page);
  await scrollTo(page, '[data-section=about]', 0.15); const about = await geom(page);
  await scrollTo(page, '[data-section=works]', 0.4); const works = await geom(page);
  await scrollTo(page, '[data-section=cta]', 0.6);
  await page.waitForTimeout(800);
  const cta = await geom(page);
  const ctaWm = await P(page, () => { const r = document.querySelector('[data-cta-word] .wm-line').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, w: r.width }; });
  if (!(hero.st.alpha > 0.95)) fails.push(`в hero облако не видно (прозрачность ${hero.st.alpha.toFixed(2)})`);
  const aboutH = about.bb.bottom - about.bb.top;
  if (!(aboutH > about.vh * 0.3)) fails.push(`в «Собираю продукт» частицы не рассыпались: высота облака ${aboutH.toFixed(0)} px`);
  if (!(about.st.alpha < 0.6 && about.st.alpha > 0.1)) fails.push(`в «Собираю продукт» облако должно стать фоном (прозрачность ${about.st.alpha.toFixed(2)})`);
  if (!(works.st.alpha < 0.05)) fails.push(`у работ облако не погасло (прозрачность ${works.st.alpha.toFixed(2)})`);
  if (!works.st.paused) fails.push('у работ рендер не на паузе');
  if (!(cta.st.alpha > 0.9)) fails.push(`у заказа облако не вернулось (прозрачность ${cta.st.alpha.toFixed(2)})`);
  const w = cta.bb.right - cta.bb.left;
  if (w < ctaWm.w * 0.9) fails.push(`у заказа слово не собралось: ширина облака ${w.toFixed(0)} из ${ctaWm.w.toFixed(0)}`);
  const tolC = (ctaWm.bottom - ctaWm.top) * 0.15;
  if (!(cta.bb.top >= ctaWm.top - tolC && cta.bb.bottom <= ctaWm.bottom + tolC)) fails.push(`у заказа облако не на месте слова (${cta.bb.top.toFixed(0)}–${cta.bb.bottom.toFixed(0)}, место ${ctaWm.top.toFixed(0)}–${ctaWm.bottom.toFixed(0)})`);
  if (cta.bb.bottom > cta.footerTop) fails.push(`футер подрезает слово: низ облака ${cta.bb.bottom.toFixed(0)}, футер ${cta.footerTop.toFixed(0)}`);
  if (cta.bb.bottom > cta.vh || cta.bb.top < 0) fails.push(`в финале слово за краем экрана (${cta.bb.top.toFixed(0)}–${cta.bb.bottom.toFixed(0)} при высоте ${cta.vh})`);
  // Конец страницы: слово целиком над футером.
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(1200);
  const end = await geom(page);
  if (end.bb.bottom > end.footerTop) fails.push(`в конце страницы футер подрезает слово (${end.bb.bottom.toFixed(0)} > ${end.footerTop.toFixed(0)})`);
  await scrollTo(page, 'top', 0);
  return fails;
}

// Reduced motion: слово сразу на месте, без разлёта и реакции на курсор, у работ гаснет, у заказа появляется.
async function reduced(page) {
  const fails = [];
  const s = await P(page, () => window.__particles?.state());
  if (!s) return fails; // без WebGL проверено в particlesDrawn
  if (!s.reduce) fails.push('state.reduce = false при reducedMotion: reduce');
  const g = await geom(page);
  if (g.st.alpha < 0.95) fails.push(`reduced: слово не видно сразу (прозрачность ${g.st.alpha.toFixed(2)})`);
  if ((g.bb.right - g.bb.left) < g.boxW * 0.9) fails.push('reduced: слово не стоит в форме wordmark');
  await page.mouse.move((g.wm.left + g.wm.right) / 2, (g.wm.top + g.wm.bottom) / 2, { steps: 5 });
  await page.waitForTimeout(300);
  const moved = await P(page, () => window.__particles.displaced(1));
  if (moved) fails.push(`reduced: курсор сдвинул ${moved} частиц`);
  await scrollTo(page, '[data-section=about]', 0.15);
  const ab = await geom(page);
  if ((ab.bb.bottom - ab.bb.top) > (g.wm.bottom - g.wm.top) * 1.3) fails.push('reduced: частицы разлетелись при скролле');
  await scrollTo(page, '[data-section=cta]', 0.6);
  const c = await geom(page);
  if (c.st.alpha < 0.9) fails.push(`reduced: у заказа слова нет (прозрачность ${c.st.alpha.toFixed(2)})`);
  await scrollTo(page, 'top', 0);
  return fails;
}

// Кадры: старт, середина скролла, финал — в один jpg рядом.
async function frames(page, ctx, suffix = '') {
  const shots = [];
  for (const [sel, f] of [['top', 0], ['[data-section=about]', 0.15], ['[data-section=cta]', 0.6]]) {
    await scrollTo(page, sel, f);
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
    await waitGl(lp.page);
    await waitIntro(lp.page);
    await frames(lp.page, ctx, '-light');
    return lp.errors.map((e) => `светлая тема: ${e}`);
  } finally { await lp.close(); }
}

export async function test(page, ctx) {
  const fails = [...(await particlesDrawn(page, ctx))];
  const gl = await P(page, () => document.querySelector('[data-scene-particles]')?.dataset.gl);
  if (ctx.reduced) return gl === 'ok' ? [...fails, ...(await reduced(page))] : fails;
  await settle(page);
  const tests = gl === 'ok' ? [composition, pointer, choreography, frames, lightFrames, themeTests] : [frames, themeTests];
  for (const t of tests) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
