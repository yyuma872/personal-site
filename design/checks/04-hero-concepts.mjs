// Проверки 04-hero-concepts: три концепции первого экрана, переключение плавающей панелью.
// Сцена: [data-stage] с data-concept (какая концепция нарисована), data-gl (ok | off) и data-running (1 | 0).
// data-concept и data-gl ставятся вместе, когда новая концепция нарисовала первый кадр или показала статичный фолбэк.
import { themeTests } from './_theme.mjs';

const CONCEPTS = ['glyph', 'workshop', 'liquid'];

export const required = [
  ['[data-concept-option]', 3, 3],
  '[data-options-panel]',
  'nav[data-menu-capsule]',
  '[data-stage][data-concept][data-gl]',
  '[data-hero]',
  'a[data-order][href^="https://t.me/"][href*="?text=%D0"]',
  'footer a[href*="05-privacy"]',
  'html[data-theme]',
];

const waitConcept = (page, id, timeout = 20000) => page.waitForSelector(
  `[data-stage][data-concept="${id}"][data-gl]`, { state: 'attached', timeout },
).then(() => true, () => false);

// Каждая концепция: клик по варианту меняет data-concept на сцене и разметку hero, у варианта есть имя и строка идеи.
async function switching(page) {
  const fails = [];
  const opts = page.locator('[data-concept-option]');
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const o = opts.nth(i);
    const id = await o.getAttribute('data-concept');
    ids.push(id);
    const name = (await o.locator('.nm').innerText().catch(() => '')).trim();
    const idea = (await o.locator('.idea').textContent().catch(() => '') || '').trim();
    if (!name) fails.push(`вариант ${i + 1}: нет имени (.nm)`);
    if (idea.length < 12) fails.push(`вариант ${i + 1}: нет строки идеи (.idea)`);
  }
  if (ids.join() !== CONCEPTS.join()) fails.push(`варианты: ${ids.join()}, ожидались ${CONCEPTS.join()}`);
  for (const id of [...CONCEPTS.slice(1), CONCEPTS[0]]) {
    await page.locator(`[data-concept-option][data-concept="${id}"]`).click();
    if (!(await waitConcept(page, id))) { fails.push(`после клика по «${id}» сцена не показала data-concept="${id}" с data-gl`); continue; }
    const hero = await page.locator('[data-hero]').getAttribute('data-hero');
    if (hero !== id) fails.push(`после клика по «${id}» hero = ${hero}`);
    const gl = await page.locator('[data-stage]').getAttribute('data-gl');
    if (gl !== 'ok') fails.push(`концепция «${id}»: data-gl = ${gl} (в Chromium программный WebGL есть, ожидался ok)`);
    const h1 = (await page.locator('h1').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    if (!/вручную/i.test(h1)) fails.push(`концепция «${id}»: в h1 нет слова «вручную» (${h1})`);
  }
  return fails;
}

// Клавиатура: стрелка в группе меняет концепцию.
async function keyboard(page) {
  const first = page.locator('[data-concept-option] input').first();
  await first.focus();
  await first.press('Space');
  await waitConcept(page, CONCEPTS[0]);
  await page.keyboard.press('ArrowRight');
  return (await waitConcept(page, CONCEPTS[1])) ? [] : ['стрелка вправо в группе концепций не сменила data-concept'];
}

// Панель целиком в окне и не перекрывает кнопку меню.
async function panelInView(page) {
  const r = await page.locator('[data-options-panel]').boundingBox();
  const vp = page.viewportSize();
  if (!r) return ['панель концепций не видна'];
  const fails = [];
  if (r.x < 0 || r.y < 0 || r.x + r.width > vp.width + 0.5 || r.y + r.height > vp.height + 0.5) fails.push(`панель выходит за окно: ${JSON.stringify(r)}`);
  const m = await page.locator('nav[data-menu-capsule]').boundingBox();
  if (m && !(m.y + m.height <= r.y || r.y + r.height <= m.y)) fails.push('панель концепций перекрывает капсулу меню');
  return fails;
}

// Хореография: в «Обо мне» объект становится фоном, у работ уходит и рендер стоит на паузе, в финале возвращается.
async function choreography(page) {
  const fails = [];
  for (const id of CONCEPTS) {
    await page.locator(`[data-concept-option][data-concept="${id}"]`).click();
    await waitConcept(page, id);
    const at = async (sel, frac) => {
      await page.evaluate(([s, f]) => {
        const el = document.querySelector(s);
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + f * el.offsetHeight, behavior: 'instant' });
      }, [sel, frac]);
      await page.waitForTimeout(450);
      return page.evaluate(() => {
        const s = document.querySelector('[data-stage]');
        return { op: Number(getComputedStyle(s).opacity), vis: Number(s.dataset.visible ?? -1), running: s.dataset.running };
      });
    };
    const hero = await at('[data-hero]', 0);
    const about = await at('[data-section=about]', 0.1);
    const works = await at('[data-section=works]', 0.05);
    const cta = await at('[data-section=cta]', 0.6);
    if (hero.running !== '1') fails.push(`«${id}»: в hero рендер не идёт (data-running=${hero.running})`);
    if (!(about.vis > 0.05 && about.vis < 0.6)) fails.push(`«${id}»: в «Обо мне» объект должен стать фоном (видимость ${about.vis})`);
    if (works.running !== '0') fails.push(`«${id}»: у работ объект не ушёл или рендер не на паузе (видимость ${works.vis}, data-running=${works.running})`);
    if (!(cta.vis > 0.6)) fails.push(`«${id}»: в финале объект не вернулся (видимость ${cta.vis})`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(300);
  }
  return fails;
}

// devicePixelRatio 3: буфер холста не больше 2 пикселей на CSS-пиксель (телефон).
async function dprCap(page, ctx) {
  if (ctx.vp.name !== '390') return [];
  const fails = [];
  const hi = await ctx.open({ deviceScaleFactor: 3 });
  try {
    for (const id of CONCEPTS) {
      await hi.page.goto(`${ctx.url}?concept=${id}&panel=0`, { waitUntil: 'load' });
      await hi.page.waitForSelector(`[data-stage][data-concept="${id}"][data-gl="ok"]`, { state: 'attached', timeout: 20000 })
        .catch(() => fails.push(`dpr 3, «${id}»: сцена не нарисовалась`));
      const k = await hi.page.$$eval('[data-stage] canvas, .scene-front canvas', (cs) => cs.map((c) => c.width / Math.max(1, c.clientWidth)));
      if (!k.length) fails.push(`dpr 3, «${id}»: нет canvas`);
      for (const v of k) if (v > 2.01) fails.push(`dpr 3, «${id}»: буфер ${v.toFixed(2)} px на CSS-пиксель, нужно не больше 2`);
    }
    fails.push(...hi.errors.map((e) => `dpr 3: ${e}`));
  } finally { await hi.close(); }
  return fails;
}

// Нет WebGL: у каждой концепции статичный фолбэк, data-gl="off", ошибок в консоли нет.
async function noWebGL(page, ctx) {
  if (ctx.vp.name !== '1440') return [];
  const fails = [];
  const off = await ctx.open();
  try {
    await off.page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/i.test(type) ? null : orig.call(this, type, ...rest);
      };
    });
    for (const id of CONCEPTS) {
      await off.page.goto(`${ctx.url}?concept=${id}&panel=0`, { waitUntil: 'load' });
      const ok = await off.page.waitForSelector(`[data-stage][data-concept="${id}"][data-gl="off"]`, { state: 'attached', timeout: 20000 }).then(() => true, () => false);
      if (!ok) { fails.push(`без WebGL «${id}»: нет data-gl="off"`); continue; }
      await off.page.waitForTimeout(500); // фолбэк проявляется за --d-fade (300 мс)
      const shown = await off.page.evaluate(() => [...document.querySelectorAll('[data-fallback]')]
        .filter((el) => el.getClientRects().length && Number(getComputedStyle(el).opacity) > 0.9).length);
      if (!shown) fails.push(`без WebGL «${id}»: статичный фолбэк [data-fallback] не виден`);
    }
    fails.push(...off.errors.map((e) => `без WebGL: ${e}`));
  } finally { await off.close(); }
  return fails;
}

// Reduced motion: каждая концепция рисует статичный кадр, цикл рендера не крутится.
async function reducedStatic(page) {
  const fails = [];
  for (const id of CONCEPTS) {
    await page.locator(`[data-concept-option][data-concept="${id}"]`).click();
    if (!(await waitConcept(page, id))) { fails.push(`reduced, «${id}»: сцена не ответила`); continue; }
    const running = await page.locator('[data-stage]').getAttribute('data-running');
    if (running !== '0') fails.push(`reduced, «${id}»: data-running=${running}, ожидался статичный кадр (0)`);
  }
  return fails;
}

export async function test(page, ctx) {
  if (ctx.reduced) return reducedStatic(page);
  const fails = [];
  for (const t of [switching, keyboard, panelInView, choreography, themeTests, dprCap, noWebGL]) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
