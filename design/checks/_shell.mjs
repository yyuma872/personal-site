// Общие проверки для закрытой части (вход, дашборд, страницы на AppShell).
// В закрытой части нет капсулы меню: переключатель темы [data-theme-switch] стоит
// в настройках внизу боковой панели (дашборд) или прямо на странице (вход).
// Контракт темы тот же, что в DESIGN.md › Тема и checks/_theme.mjs.
import { brightLimeAudit, contrastAudit, settle } from './_theme.mjs';

export const SETTINGS_BTN = '[data-shell-sidebar] button[data-shell-settings]';

// Открыть и закрыть настройки AppShell.
export const shellSettings = {
  async open(page) {
    await page.locator(SETTINGS_BTN).click();
    await page.waitForSelector('[data-theme-switch]', { state: 'visible', timeout: 3000 });
    await page.waitForTimeout(350);
  },
  async close(page) {
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-theme-switch]', { state: 'detached', timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(300);
  },
};

const state = (page) => page.evaluate(() => {
  const d = document.documentElement;
  let stored = null;
  try { stored = localStorage.getItem('theme-mode'); } catch { /* нет хранилища */ }
  const bg = getComputedStyle(document.body).backgroundColor;
  const m = bg.match(/\d+(\.\d+)?/g).map(Number);
  return {
    theme: d.dataset.theme, mode: d.dataset.themeMode, stored, bodyBg: bg,
    htmlBg: getComputedStyle(d).backgroundColor, rootBg: getComputedStyle(document.getElementById('root') || d).backgroundColor,
    scheme: getComputedStyle(d).colorScheme,
    light: (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255,
  };
});
const waitTheme = (page, theme) => page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme, { timeout: 5000 }).catch(() => {});
const pick = async (page, mode, expect) => {
  await page.locator(`[data-theme-switch] [data-theme-mode="${mode}"]`).click();
  if (expect) await waitTheme(page, expect);
  await page.waitForTimeout(100);
  await settle(page);
};

// Тема: по умолчанию «Система» (тёмная), выбор светлой сохраняется и применяется до отрисовки,
// контраст текста в обеих темах, система меняется на лету. Снимает <имя>-light-<ширина>.png.
// ui: { open(page), close(page) } — как показать переключатель (у входа он всегда на странице).
export async function shellThemeTests(page, ctx, ui = shellSettings) {
  const fails = [];
  const s0 = await state(page);
  if (s0.theme !== 'dark') fails.push(`colorScheme dark, режим по умолчанию: data-theme = ${s0.theme}, нужна dark`);
  if (s0.mode !== 'system') fails.push(`режим по умолчанию: data-theme-mode = ${s0.mode}, нужен system`);

  for (const b of (await contrastAudit(page)).bad) fails.push(`тёмная тема, контраст: ${b}`);

  await ui.open(page);
  const sw = page.locator('[data-theme-switch]');
  if ((await sw.locator('[data-theme-mode]').count()) !== 3) fails.push('в [data-theme-switch] не три кнопки [data-theme-mode]');
  for (const b of (await contrastAudit(page)).bad) fails.push(`тёмная тема, настройки открыты, контраст: ${b}`);

  await pick(page, 'light', 'light');
  const s1 = await state(page);
  if (s1.theme !== 'light') fails.push(`после «Светлая»: data-theme = ${s1.theme}`);
  if (s1.stored !== 'light') fails.push(`после «Светлая»: localStorage theme-mode = ${s1.stored}`);
  if (!(await sw.locator('[data-theme-mode="light"][aria-pressed="true"]').count())) fails.push('кнопка «Светлая» не отмечена aria-pressed');
  if (s1.light < 0.85) fails.push(`светлая тема: фон body тёмный (${s1.bodyBg})`);
  if (s1.htmlBg !== s1.bodyBg || s1.rootBg !== s1.bodyBg) fails.push(`светлая тема: фон html/body/#root разный (${s1.htmlBg} / ${s1.bodyBg} / ${s1.rootBg})`);
  if (!/light/.test(s1.scheme)) fails.push(`светлая тема: color-scheme у html = ${s1.scheme}`);
  for (const b of (await contrastAudit(page)).bad) fails.push(`светлая тема, настройки открыты, контраст: ${b}`);
  for (const b of await brightLimeAudit(page)) fails.push(`светлая тема, настройки открыты, яркий лайм: ${b}`);
  await ui.close(page);
  for (const b of await brightLimeAudit(page)) fails.push(`светлая тема, яркий лайм: ${b}`);
  const light = await contrastAudit(page);
  if (light.checked < 5) fails.push(`светлая тема: проверено всего ${light.checked} текстовых элементов`);
  for (const b of light.bad) fails.push(`светлая тема, контраст: ${b}`);
  if (ctx.shot) {
    await page.evaluate(() => document.activeElement?.blur());
    await ctx.shot(`${ctx.name}-light-${ctx.vp.name}`);
  }

  await page.goto(ctx.url, { waitUntil: 'domcontentloaded' });
  const early = await page.evaluate(() => document.documentElement.dataset.theme);
  if (early !== 'light') fails.push(`после перезагрузки к DOMContentLoaded data-theme = ${early}, нужна light (вспышка темы)`);
  await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 }).catch(() => fails.push('после перезагрузки нет body[data-ready]'));
  await page.waitForTimeout(700);

  await ui.open(page);
  await pick(page, 'dark', 'dark');
  if ((await state(page)).theme !== 'dark') fails.push('после «Тёмная» data-theme не dark');
  await pick(page, 'system', 'dark');
  const s3 = await state(page);
  if (s3.theme !== 'dark' || s3.stored !== 'system') fails.push(`после «Система» при тёмной системе: data-theme = ${s3.theme}, хранится ${s3.stored}`);
  await ui.close(page);

  const sys = await ctx.open({ colorScheme: 'light' });
  try {
    await sys.page.goto(ctx.url, { waitUntil: 'domcontentloaded' });
    const t = await sys.page.evaluate(() => document.documentElement.dataset.theme);
    if (t !== 'light') fails.push(`colorScheme light, режим «Система»: data-theme = ${t} к DOMContentLoaded`);
    await sys.page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 });
    await sys.page.waitForTimeout(500);
    await sys.page.emulateMedia({ colorScheme: 'dark' });
    await waitTheme(sys.page, 'dark');
    const t2 = await sys.page.evaluate(() => document.documentElement.dataset.theme);
    if (t2 !== 'dark') fails.push(`режим «Система»: после смены системы на тёмную data-theme = ${t2}`);
    fails.push(...sys.errors.map((e) => `colorScheme light: ${e}`));
  } finally { await sys.close(); }
  return fails;
}

// AppShell: пять пунктов (Главная, Документы, База знаний, Портфолио, Настройки), текущий отмечен
// aria-current, на 390 панель становится нижней строкой вкладок и не перекрывает контент.
export async function shellNavTests(page, ctx, currentHref) {
  const fails = [];
  const hrefs = await page.locator('[data-shell-sidebar] nav a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  for (const h of ['11-dashboard.html', '12-documents.html', '13-knowledge.html', '14-portfolio-admin.html']) {
    if (!hrefs.includes(h)) fails.push(`в боковой панели нет ссылки ${h}`);
  }
  if (!(await page.locator(SETTINGS_BTN).count())) fails.push('в боковой панели нет кнопки настроек [data-shell-settings]');
  const cur = await page.locator('[data-shell-sidebar] a[aria-current="page"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  if (cur.length !== 1 || cur[0] !== currentHref) fails.push(`aria-current="page" должен быть только у ${currentHref}, сейчас: ${JSON.stringify(cur)}`);
  const box = await page.locator('[data-shell-sidebar]').boundingBox();
  if (!box) return [...fails, 'боковая панель не видна'];
  if (ctx.vp.name === '390') {
    if (box.y + box.height < ctx.vp.height - 40) fails.push(`на 390 панель не внизу экрана (y ${box.y.toFixed(0)}, h ${box.height.toFixed(0)})`);
    const tabs = await page.locator('[data-shell-sidebar] nav a, [data-shell-sidebar] [data-shell-settings]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    if (tabs.some((h) => h < 44)) fails.push(`на 390 вкладки ниже 44px: ${tabs.map((h) => h.toFixed(0)).join(', ')}`);
    // Последний элемент контента прокручивается выше панели вкладок.
    const gap = await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      const main = document.querySelector('.shell-main');
      const last = [...main.querySelectorAll('*')].filter((e) => e.getClientRects().length).reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0);
      const bar = document.querySelector('[data-shell-sidebar]').getBoundingClientRect().top;
      window.scrollTo({ top: 0, behavior: 'instant' });
      return bar - last;
    });
    if (gap < 0) fails.push(`на 390 конец контента уходит под панель вкладок на ${(-gap).toFixed(0)}px`);
  } else if (box.x > 24 || box.width > 320) fails.push(`на 1440 боковая панель не слева (x ${box.x}, ширина ${box.width})`);
  return fails;
}

// Скелетон при открытии: [data-skeleton] виден, main в aria-busy, а блоки скелетона
// [data-sk-block] стоят там же и того же размера, что и настоящие блоки (selector).
export async function skeletonMatches(ctx, selector, minBlocks = 4) {
  const fails = [];
  const { page, close } = await ctx.open();
  try {
    await page.goto(ctx.url, { waitUntil: 'commit' });
    try { await page.waitForSelector('[data-skeleton] [data-sk-block]', { state: 'attached', timeout: 15000 }); }
    catch { return ['при открытии не показан скелетон [data-skeleton] с блоками [data-sk-block]']; }
    const busy = await page.evaluate(() => document.querySelector('[aria-busy="true"]') != null);
    if (!busy) fails.push('пока идёт загрузка, нет контейнера с aria-busy="true"');
    const boxes = (sel) => page.locator(sel).evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y + window.scrollY, w: r.width, h: r.height };
    }));
    const sk = await boxes('[data-skeleton] [data-sk-block]');
    // Скелетон виден около 600 мс; если Google Fonts к этому моменту не пришли, шапка страницы (общая для скелетона
    // и контента) на запасном шрифте выше, и все блоки съезжают одинаково. Тогда y сравнивается от первого блока.
    const fontsEarly = await page.evaluate(() => document.fonts.status === 'loaded');
    await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 });
    await page.waitForTimeout(800);
    const real = await boxes(selector);
    if (sk.length < minBlocks) fails.push(`в скелетоне ${sk.length} блоков, нужно не меньше ${minBlocks}`);
    const n = Math.min(sk.length, real.length);
    for (let i = 0; i < n; i++) {
      const a = { ...sk[i] }, b = { ...real[i] };
      if (!fontsEarly) { a.y -= sk[0].y; b.y -= real[0].y; }
      const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h));
      if (d > 4) fails.push(`блок скелетона ${i + 1} не повторяет блок ${i + 1}: ${JSON.stringify(a)} против ${JSON.stringify(b)}`);
    }
  } finally { await close(); }
  return fails;
}

// Перетаскивание за ручку [data-drag-handle] первого элемента на место второго.
export async function dragFirstOntoSecond(page, itemSel, idAttr) {
  const ids = () => page.locator(itemSel).evaluateAll((els, a) => els.map((e) => e.getAttribute(a)), idAttr);
  const before = await ids();
  if (before.length < 2) return { fails: [`для перетаскивания нужно 2 элемента ${itemSel}, есть ${before.length}`] };
  const handle = page.locator(itemSel).first().locator('[data-drag-handle]');
  if (!(await handle.count())) return { fails: [`у ${itemSel} нет ручки [data-drag-handle]`] };
  await handle.scrollIntoViewIfNeeded();
  const h = await handle.boundingBox();
  const second = await page.locator(itemSel).nth(1).boundingBox();
  const x = h.x + h.width / 2, y = h.y + h.height / 2;
  const dy = second.y + second.height * 0.75 - y;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) { await page.mouse.move(x, y + (dy * i) / 16); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.waitForTimeout(600);
  const after = await ids();
  const fails = [];
  if (after[0] !== before[1] || after[1] !== before[0]) fails.push(`перетаскивание первого на место второго не поменяло порядок: ${before.join(',')} → ${after.join(',')}`);
  return { fails, before, after };
}
