// Проверки 01-home: главная.
import { themeTests } from './_theme.mjs';

export const required = [
  'nav[data-menu-capsule]',
  '[data-section=hero]',
  '[data-section=about]',
  '[data-section=portfolio-teaser] a[href*="02-portfolio"]',
  'a[data-order][href^="https://t.me/"][href*="?text=%D0"]',
  'footer a[href*="05-privacy"]',
  '[data-lang-switch]',
  // «Ртуть»: фиксированная сцена с каплей и капля у блока заказа. data-gl: ok (WebGL) или off (статичный градиент).
  ['[data-drop]', 2, 2],
  ['[data-drop][data-gl]', 2, 2],
  'html[data-theme]',
];

// Сферы из CSS на главной больше нет.
async function noOrb(page) {
  const n = await page.locator('.orb, .orb-wrap, .orb-ring').count();
  return n ? [`на главной осталась CSS-сфера (${n} элементов .orb*)`] : [];
}

// «Ртуть» рисуется через WebGL (в Chromium с программным WebGL он есть), иначе запасной градиент виден.
async function dropDrawn(page) {
  const fails = [];
  await page.waitForFunction(() => [...document.querySelectorAll('[data-drop]')].every((d) => d.dataset.gl), null, { timeout: 15000 }).catch(() => {});
  const st = await page.$$eval('[data-drop]', (ds) => ds.map((d) => ({
    gl: d.dataset.gl, canvas: !!d.querySelector('canvas'),
    fb: getComputedStyle(d.querySelector('.drop-fallback') || d).opacity,
  })));
  st.forEach((s, i) => {
    if (s.gl === 'ok' && !s.canvas) fails.push(`капля ${i + 1}: data-gl=ok, но нет canvas`);
    if (s.gl === 'off' && Number(s.fb) < 0.99) fails.push(`капля ${i + 1}: WebGL нет, а запасной градиент не виден`);
    if (!s.gl) fails.push(`капля ${i + 1}: сцена не ответила (нет data-gl)`);
  });
  return fails;
}

// Хореография: капля в hero, в «Обо мне» растёт в фон, у работ уходит, у заказа поднимается снизу.
async function choreography(page, ctx) {
  if (ctx.reduced) return [];
  const fails = [];
  const at = async (sel, frac = 0) => {
    await page.evaluate(([s, f]) => {
      const el = document.querySelector(s);
      const top = el.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: top + f * el.offsetHeight, behavior: 'instant' });
    }, [sel, frac]);
    await page.waitForTimeout(350);
    return page.evaluate(() => {
      const d = document.querySelector('.scene [data-drop]');
      const wrap = d.closest('.scene-drop');
      const r = d.getBoundingClientRect();
      const cta = document.querySelector('.cta [data-drop]').getBoundingClientRect();
      return { w: r.width, op: Number(getComputedStyle(wrap).opacity), ctaTop: cta.top, vh: innerHeight };
    });
  };
  const hero = await at('[data-section=hero]');
  const about = await at('[data-section=about]', 0.15);
  const pf = await at('[data-section=portfolio-teaser]', 0.3);
  const cta = await at('[data-section=cta]', 0.5);
  if (!(about.w > hero.w * 1.6)) fails.push(`в «Обо мне» капля не выросла: ${hero.w.toFixed(0)} → ${about.w.toFixed(0)} px`);
  if (!(about.op < 0.6 && about.op > 0.1)) fails.push(`в «Обо мне» капля должна стать фоном (прозрачность ${about.op.toFixed(2)})`);
  if (!(pf.op < 0.05)) fails.push(`у работ капля не ушла (прозрачность ${pf.op.toFixed(2)})`);
  if (!(cta.ctaTop < cta.vh)) fails.push(`у блока заказа капля не поднялась в экран (top ${cta.ctaTop.toFixed(0)}, экран ${cta.vh})`);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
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

export async function test(page, ctx) {
  const fails = [...(await noOrb(page)), ...(await dropDrawn(page))];
  if (ctx.reduced) return fails;
  for (const t of [choreography, orderText, keyboard, themeTests, language]) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
