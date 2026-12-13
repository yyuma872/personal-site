// Проверки 01-home: главная.
import { themeTests, settle } from './_theme.mjs';
import { menuLinks } from './_menu.mjs';

export const required = [
  'nav[data-menu-capsule]',
  '[data-section=hero]',
  '[data-section=about]',
  '[data-section=portfolio-teaser] a[href*="02-portfolio"]',
  'a[data-order][href^="https://t.me/"][href*="?text=%D0"]',
  'footer a[href*="05-privacy"]',
  '[data-lang-switch]',
  // Облако частиц DEPLOY (из 04b-hero-ref): одна сцена на страницу, второе место слова в блоке заказа.
  '[data-section=hero] h1 [data-brand][aria-label="DEPLOY"]',
  '[data-section=build]',
  ['[data-scene-particles]', 1, 1],
  ['[data-cta-word]', 1, 1],
  'html[data-theme]',
];

// Порядок секций: hero → обо мне → собираю продукт → работы → заказ.
async function order(page) {
  const ids = await page.$$eval('main > section[data-section]', (ss) => ss.map((s) => s.dataset.section));
  const want = ['hero', 'about', 'build', 'portfolio-teaser', 'cta'];
  return ids.join() === want.join() ? [] : [`порядок секций ${ids.join(' → ')}, нужен ${want.join(' → ')}`];
}

// Сферы и «Ртути» на главной больше нет.
async function noOldObjects(page) {
  const n = await page.locator('.orb, .orb-wrap, .orb-ring, [data-drop], .drop-fallback').count();
  return n ? [`на главной остались старые объекты (.orb* или «Ртуть» [data-drop]): ${n}`] : [];
}

const P = (page, fn, arg) => page.evaluate(fn, arg);
const waitGl = (page) => page.waitForFunction(() => document.querySelector('[data-scene-particles]')?.dataset.gl, null, { timeout: 15000 }).catch(() => {});

// Облако нарисовано: при WebGL есть canvas и частицы, без него виден текстовый wordmark.
async function particlesDrawn(page, ctx) {
  await waitGl(page);
  const s = await P(page, () => {
    const h = document.querySelector('[data-scene-particles]');
    return { gl: h?.dataset.gl, canvas: !!h?.querySelector('canvas'), n: window.__particles?.count || 0, canvases: document.querySelectorAll('canvas').length,
      color: getComputedStyle(document.querySelector('[data-brand] .wm-line')).color, flag: document.documentElement.dataset.particles };
  });
  if (!s.gl) return ['облако не ответило (нет data-gl)'];
  if (s.gl === 'off') return s.color.endsWith(', 0)') || s.color === 'transparent' ? ['WebGL нет, а текстовый wordmark прозрачный'] : [];
  const fails = [];
  if (!s.canvas) fails.push('data-gl=ok, но нет canvas');
  if (s.canvases !== 1) fails.push(`на странице ${s.canvases} canvas, нужна одна система частиц`);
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
const scrollTo = async (page, sel, frac) => {
  await page.evaluate(([s, f]) => {
    if (s === 'top') { window.scrollTo({ top: 0, behavior: 'instant' }); return; }
    const el = document.querySelector(s);
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + f * el.offsetHeight, behavior: 'instant' });
  }, [sel, frac]);
  await page.waitForTimeout(1300);
};

// Хореография как в 04b: слово в hero → тихое облако в «Обо мне» и «Собираю продукт» → гаснет у работ → у заказа снова DEPLOY.
async function choreography(page) {
  const fails = [];
  await page.waitForFunction(() => window.__particles?.state().introDone, null, { timeout: 15000 }).catch(() => {});
  await scrollTo(page, 'top', 0); const hero = await geom(page);
  if (!(hero.st.alpha > 0.95)) fails.push(`в hero облако не видно (прозрачность ${hero.st.alpha.toFixed(2)})`);
  const w = hero.bb.right - hero.bb.left;
  if (w < hero.boxW * 0.9) fails.push(`в hero слово не во всю ширину: ${w.toFixed(0)} из ${hero.boxW.toFixed(0)} px`);
  for (const [sel, name] of [['[data-section=about]', '«Обо мне»'], ['[data-section=build]', '«Собираю продукт»']]) {
    await scrollTo(page, sel, 0.3);
    const g = await geom(page);
    if (!((g.bb.bottom - g.bb.top) > g.vh * 0.3)) fails.push(`в ${name} частицы не рассыпались: высота облака ${(g.bb.bottom - g.bb.top).toFixed(0)} px`);
    if (!(g.st.alpha < 0.6 && g.st.alpha > 0.1)) fails.push(`в ${name} облако должно быть тихим фоном (прозрачность ${g.st.alpha.toFixed(2)})`);
  }
  await scrollTo(page, '[data-section=portfolio-teaser]', 0.4);
  const works = await geom(page);
  if (!(works.st.alpha < 0.05)) fails.push(`у работ облако не погасло (прозрачность ${works.st.alpha.toFixed(2)})`);
  if (!works.st.paused) fails.push('у работ рендер не на паузе');
  await scrollTo(page, '[data-section=cta]', 0.6);
  await page.waitForTimeout(800);
  const cta = await geom(page);
  const ctaWm = await P(page, () => { const r = document.querySelector('[data-cta-word] .wm-line').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, w: r.width }; });
  if (!(cta.st.alpha > 0.9)) fails.push(`у заказа облако не вернулось (прозрачность ${cta.st.alpha.toFixed(2)})`);
  if ((cta.bb.right - cta.bb.left) < ctaWm.w * 0.9) fails.push('у заказа слово DEPLOY не собралось');
  const tol = (ctaWm.bottom - ctaWm.top) * 0.15;
  if (!(cta.bb.top >= ctaWm.top - tol && cta.bb.bottom <= ctaWm.bottom + tol)) fails.push(`у заказа облако не на месте слова (${cta.bb.top.toFixed(0)}–${cta.bb.bottom.toFixed(0)}, место ${ctaWm.top.toFixed(0)}–${ctaWm.bottom.toFixed(0)})`);
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(1200);
  const end = await geom(page);
  if (end.bb.bottom > end.footerTop) fails.push(`в конце страницы футер подрезает слово (${end.bb.bottom.toFixed(0)} > ${end.footerTop.toFixed(0)})`);
  await scrollTo(page, 'top', 0);
  return fails;
}

// Reduced motion: слово сразу на месте, при скролле не разлетается, у заказа появляется.
async function reducedParticles(page) {
  const fails = [];
  const s = await P(page, () => window.__particles?.state());
  if (!s) return fails;
  if (!s.reduce) fails.push('state.reduce = false при reducedMotion: reduce');
  const g = await geom(page);
  if (g.st.alpha < 0.95) fails.push(`reduced: слово не видно сразу (прозрачность ${g.st.alpha.toFixed(2)})`);
  await scrollTo(page, '[data-section=about]', 0.3);
  const ab = await geom(page);
  if ((ab.bb.bottom - ab.bb.top) > (g.wm.bottom - g.wm.top) * 1.3) fails.push('reduced: частицы разлетелись при скролле');
  await scrollTo(page, '[data-section=cta]', 0.6);
  const c = await geom(page);
  if (c.st.alpha < 0.9) fails.push(`reduced: у заказа слова нет (прозрачность ${c.st.alpha.toFixed(2)})`);
  await scrollTo(page, 'top', 0);
  return fails;
}

// Текст заказа: кириллица и перенос строки кодируются и раскодируются без потерь.
async function orderText(page) {
  const fails = [];
  const hrefs = await page.locator('a[data-order]').evaluateAll((as) => as.map((a) => a.href));
  if (!hrefs.length) return ['нет ни одной a[data-order]'];
  for (const href of hrefs) {
    const text = new URL(href).searchParams.get('text') || '';
    if (!/^Здравствуйте/.test(text) || !text.includes('\n')) fails.push(`текст заказа раскодирован неверно: ${JSON.stringify(text)} (${href})`);
  }
  return fails;
}

// Клавиатура (только 1440): Enter по кнопке капсулы даёт [data-menu-open], Escape снимает и возвращает фокус.
async function keyboard(page, ctx) {
  if (ctx.vp.name !== '1440') return [];
  const fails = [];
  const btn = page.locator('nav[data-menu-capsule] button[aria-controls]');
  if ((await btn.count()) !== 1) return ['в капсуле нет кнопки меню с aria-controls'];
  await btn.focus();
  await page.keyboard.press('Enter');
  try { await page.waitForSelector('[data-menu-open]', { state: 'attached', timeout: 2000 }); }
  catch { fails.push('Enter по кнопке капсулы не дал [data-menu-open]'); return fails; }
  const inside = await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));
  if (!inside) fails.push('после открытия фокус не внутри меню');
  await page.keyboard.press('Escape');
  try { await page.waitForSelector('[data-menu-open]', { state: 'detached', timeout: 2000 }); }
  catch { fails.push('Escape не снял [data-menu-open]'); return fails; }
  await page.waitForTimeout(700); // морфинг обратно в капсулу
  const back = await page.evaluate(() => document.activeElement?.matches('nav[data-menu-capsule] button[aria-controls]') ?? false);
  if (!back) fails.push('после Escape фокус не вернулся на кнопку меню');
  return fails;
}

// Язык: переключатель меняет тексты и ссылку заказа без перезагрузки. Идёт последним: оставляет страницу на EN.
async function language(page) {
  const fails = [];
  const before = await page.locator('h1').innerText();
  await page.evaluate(() => { window.__noReload = true; });
  await page.locator('footer [data-lang-switch] button', { hasText: 'EN' }).first().click();
  await page.waitForTimeout(400);
  const after = await page.locator('h1').innerText();
  const lang = await page.evaluate(() => document.documentElement.lang);
  const kept = await page.evaluate(() => window.__noReload === true);
  const href = await page.locator('a[data-order]').first().getAttribute('href');
  if (after === before) fails.push('после EN заголовок h1 не изменился');
  if (lang !== 'en') fails.push(`после EN html[lang] = ${lang}`);
  if (!kept) fails.push('переключение языка перезагрузило страницу');
  if (!href?.includes('?text=Hi')) fails.push(`после EN ссылка заказа не на английском: ${href}`);
  return fails;
}

// Ссылка на резюме из «Обо мне».
async function resumeLink(page) {
  const href = await page.locator('[data-section=about] a[data-resume-link]').getAttribute('href').catch(() => null);
  return href?.includes('06-resume') ? [] : [`в «Обо мне» нет ссылки на резюме (${href})`];
}

// Капсула на телефоне не перекрывает кнопку заказа в блоке заказа: прокрутка ставит низ CTA в зону капсулы
// (по 4px шагов от низа экрана до 140px), в каждом положении видимая капсула не пересекает кнопку.
async function capsuleVsCta(page, ctx) {
  if (ctx.vp.name !== '390') return [];
  const fails = [];
  const cta = page.locator('[data-section=cta] a[data-order]');
  await cta.scrollIntoViewIfNeeded();
  for (let off = 0; off <= 140; off += 4) {
    await page.evaluate((off) => {
      const r = document.querySelector('[data-section=cta] a[data-order]').getBoundingClientRect();
      window.scrollBy(0, r.bottom - (window.innerHeight - off));
    }, off);
    await page.waitForTimeout(off % 20 === 0 ? 260 : 40);
    const hit = await page.evaluate(() => {
      const a = document.querySelector('[data-section=cta] a[data-order]').getBoundingClientRect();
      const nav = document.querySelector('nav[data-menu-capsule]');
      const layer = nav.closest('.menu-layer');
      const cs = getComputedStyle(layer);
      if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return null;
      const c = nav.getBoundingClientRect();
      const overlap = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
      return overlap > 0 ? { overlap: Math.round(overlap), opacity: cs.opacity } : null;
    });
    if (hit) { fails.push(`390: капсула перекрывает кнопку заказа на ${hit.overlap}px (низ CTA в ${off}px от низа экрана, opacity ${hit.opacity})`); break; }
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => getComputedStyle(document.querySelector('.menu-layer')).visibility);
  if (back !== 'visible') fails.push('капсула не вернулась после ухода от блока заказа');
  return fails;
}

const menu = (page, ctx) => menuLinks(page, ctx, 0);

export async function test(page, ctx) {
  const fails = [...(await order(page)), ...(await noOldObjects(page)), ...(await particlesDrawn(page, ctx))];
  const gl = await P(page, () => document.querySelector('[data-scene-particles]')?.dataset.gl);
  if (ctx.reduced) return gl === 'ok' ? [...fails, ...(await reducedParticles(page))] : fails;
  await settle(page);
  const list = [resumeLink, orderText, capsuleVsCta, keyboard, menu, themeTests, language];
  if (gl === 'ok') list.unshift(choreography);
  for (const t of list) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
