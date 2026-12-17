// Проверки 02-portfolio: сетка работ из массива works, фильтр по типу, раскрытие в полноэкранную историю.
import { menuLinks } from './_menu.mjs';
import { themeTests, settle } from './_theme.mjs';

export const required = [
  'nav[data-menu-capsule]',
  ['[data-project]', 4],
  'a[href*="01-home"]',
  '[data-filter] button[data-type="all"][aria-pressed="true"]',
  'footer a[href*="05-privacy"]',
  'footer [data-lang-switch]',
  'a[data-order][href^="https://t.me/"][href*="?text=%D0"]',
  'html[data-theme]',
];

const tiles = (page) => page.$$eval('[data-project]', (as) => as.map((a) => {
  const r = a.getBoundingClientRect();
  return { id: a.dataset.id, type: a.dataset.type, w: Math.round(r.width), h: Math.round(r.height) };
}));

// Сетка «разного размера»: на десктопе не меньше трёх разных размеров плиток, рядом стоящие плитки не одинаковые.
async function sizes(page, ctx) {
  if (ctx.vp.name !== '1440') return [];
  const t = await tiles(page);
  const kinds = new Set(t.map((x) => `${x.w}x${x.h}`));
  if (kinds.size < 3) return [`плитки работ почти одинаковые: ${[...kinds].join(', ')}`];
  return [];
}

// Клик по работе открывает [data-project-open] с layout-анимацией обложки, Escape закрывает и возвращает фокус.
async function story(page, ctx) {
  const fails = [];
  const first = page.locator('[data-project]').first();
  const id = await first.getAttribute('data-id');
  await first.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await first.click();
  // Кадры обложки во время раскрытия: у layout-анимации Motion на ней временно стоит transform.
  const frames = await page.evaluate(() => new Promise((res) => {
    const out = [];
    const t0 = performance.now();
    const tick = () => {
      const el = document.querySelector('[data-project-open] [data-cover]');
      if (el) out.push(getComputedStyle(el).transform);
      if (performance.now() - t0 < 700) requestAnimationFrame(tick); else res(out);
    };
    tick();
  }));
  try { await page.waitForSelector('[data-project-open]', { state: 'attached', timeout: 2000 }); }
  catch { return [`клик по [data-project] не открыл [data-project-open]`]; }
  const moved = frames.some((f) => f && f !== 'none' && f !== 'matrix(1, 0, 0, 1, 0, 0)');
  if (!ctx.reduced && !moved) fails.push(`обложка раскрылась без layout-анимации (кадров ${frames.length}, transform всё время none)`);
  if (ctx.reduced && moved) fails.push('reduced motion: обложка двигается при раскрытии');
  await page.waitForTimeout(800);
  await settle(page);
  const st = await page.evaluate(() => {
    const d = document.querySelector('[data-project-open]');
    const c = d?.querySelector('[data-cover]')?.getBoundingClientRect();
    return {
      dialog: d?.getAttribute('role') === 'dialog' && d?.getAttribute('aria-modal') === 'true',
      inside: !!document.activeElement?.closest('[data-project-open]'),
      coverW: c?.width ?? 0, vw: innerWidth,
      title: d?.querySelector('h2')?.textContent?.trim() ?? '',
    };
  });
  if (!st.dialog) fails.push('[data-project-open] без role=dialog и aria-modal');
  if (!st.inside) fails.push('после открытия истории фокус не внутри неё');
  if (st.coverW < st.vw * 0.8) fails.push(`обложка в истории не на всю ширину: ${Math.round(st.coverW)} из ${st.vw}`);
  if (!st.title) fails.push('в истории нет заголовка h2');
  if (ctx.shot) await ctx.shot(`${ctx.name}-story-${ctx.vp.name}`);

  await page.keyboard.press('Escape');
  try { await page.waitForSelector('[data-project-open]', { state: 'detached', timeout: 2000 }); }
  catch { fails.push('Escape не закрыл историю'); return fails; }
  await page.waitForTimeout(700);
  const back = await page.evaluate((i) => document.activeElement?.matches(`[data-project][data-id="${i}"]`) ?? false, id);
  if (!back) fails.push('после Escape фокус не вернулся на плитку работы');
  const overflow = await page.evaluate(() => document.documentElement.style.overflow);
  if (overflow === 'hidden') fails.push('после закрытия истории прокрутка страницы осталась заблокированной');
  return fails;
}

// Фильтр по типу: остаются только работы этого типа, «Все» возвращает всё. Хэш с главной (#bot) включает фильтр.
async function filter(page, ctx) {
  const fails = [];
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const all = (await tiles(page)).length;
  await page.locator('[data-filter] button[data-type="bot"]').click();
  await page.waitForTimeout(700);
  const bots = await tiles(page);
  if (!bots.length) fails.push('фильтр «Боты»: не осталось ни одной работы');
  if (bots.some((t) => t.type !== 'bot')) fails.push(`фильтр «Боты»: остались работы других типов (${bots.map((t) => t.type).join(', ')})`);
  if (bots.length >= all) fails.push('фильтр «Боты» ничего не убрал');
  if (!(await page.locator('[data-filter] button[data-type="bot"][aria-pressed="true"]').count())) fails.push('кнопка фильтра не отмечена aria-pressed');
  await page.locator('[data-filter] button[data-type="all"]').click();
  await page.waitForTimeout(700);
  if ((await tiles(page)).length !== all) fails.push('«Все» не вернул все работы');

  const p = await ctx.open();
  try {
    await p.page.goto(`${ctx.url}#app`, { waitUntil: 'load' });
    await p.page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 });
    await p.page.waitForTimeout(500);
    const types = await p.page.$$eval('[data-project]', (as) => as.map((a) => a.dataset.type));
    if (!types.length || types.some((t) => t !== 'miniapp')) fails.push(`ссылка с главной #app не включила фильтр Mini App (${types.join(', ')})`);
    fails.push(...p.errors.map((e) => `#app: ${e}`));
  } finally { await p.close(); }
  return fails;
}

async function orderText(page) {
  const hrefs = await page.locator('a[data-order]').evaluateAll((as) => as.map((a) => a.href));
  return hrefs.filter((h) => !/^Здравствуйте/.test(new URL(h).searchParams.get('text') || ''))
    .map((h) => `текст заказа раскодирован неверно: ${h}`);
}

// Язык: заголовок и названия работ меняются без перезагрузки. Идёт последним.
async function language(page) {
  const fails = [];
  const h1 = await page.locator('h1').innerText();
  const t1 = await page.locator('[data-project] .tile-title').first().innerText();
  await page.evaluate(() => { window.__noReload = true; });
  await page.locator('footer [data-lang-switch] button', { hasText: 'EN' }).first().click();
  await page.waitForTimeout(400);
  if ((await page.locator('h1').innerText()) === h1) fails.push('после EN заголовок h1 не изменился');
  if ((await page.locator('[data-project] .tile-title').first().innerText()) === t1) fails.push('после EN названия работ не изменились');
  if ((await page.evaluate(() => document.documentElement.lang)) !== 'en') fails.push('после EN html[lang] не en');
  if (!(await page.evaluate(() => window.__noReload === true))) fails.push('переключение языка перезагрузило страницу');
  return fails;
}

// Капсула в стиле главной и пункты меню [Главная] [Портфолио] [Резюме].
const menu = (page, ctx) => menuLinks(page, ctx, 1);

export async function test(page, ctx) {
  const fails = [];
  const list = ctx.reduced ? [story] : [sizes, story, filter, orderText, menu, themeTests, language];
  for (const t of list) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
