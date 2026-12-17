// Общие проверки темы для страниц с ThemeSwitch. Подключение в design/checks/<имя>.mjs:
//   import { themeTests } from './_theme.mjs';
//   export async function test(page, ctx) { return [...await themeTests(page, ctx), ...]; }
// Контракт (DESIGN.md › Тема): <html data-theme="dark|light" data-theme-mode="system|dark|light">,
// режим в localStorage['theme-mode'], переключатель [data-theme-switch] с кнопками [data-theme-mode]
// только в раскрытом меню. Основные прогоны check.mjs идут с colorScheme: 'dark'.

// Архивы концепций не меняются (задача 8), у них светлая тема ещё с ярким лаймом: аудит лайма их не трогает.
const ARCHIVE = ['03-options', '04-hero-concepts', '04b-hero-ref'];
const MENU_BTN = 'nav[data-menu-capsule] button[aria-controls]';

// Контраст текста к фактическому фону (слои полупрозрачных фонов смешиваются до непрозрачного).
// Пропускаются скрытые, aria-hidden и .sr-only. Крупный текст (от 24px или от 18.66px жирный): 3:1, остальной 4.5:1.
export function contrastAudit(page, scope = 'body') {
  return page.evaluate((scope) => {
    const parse = (s) => {
      // color-mix() вычисляется в color(srgb r g b / a) с долями 0…1.
      const c = s.match(/^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.e-]+))?\)/);
      if (c) return { r: c[1] * 255, g: c[2] * 255, b: c[3] * 255, a: c[4] === undefined ? 1 : Number(c[4]) };
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const over = (top, under) => ({
      r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1,
    });
    const lum = ({ r, g, b }) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const bgOf = (el) => {
      const layers = [];
      for (let n = el; n; n = n.parentElement) {
        const c = parse(getComputedStyle(n).backgroundColor);
        if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
      }
      let base = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
      return base;
    };
    const bad = [];
    let checked = 0;
    const root = document.querySelector(scope) || document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.textContent.trim()) continue;
      const el = t.parentElement;
      if (!el || seen.has(el)) continue;
      seen.add(el);
      if (el.closest('[aria-hidden="true"], .sr-only, [hidden], [data-skeleton], #fatal, [data-contrast-skip]')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || !el.getClientRects().length) continue;
      const fg = parse(cs.color);
      if (!fg) continue;
      const bg = bgOf(el);
      const r = ratio(fg.a < 1 ? over(fg, bg) : fg, bg);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      const need = large ? 3 : 4.5;
      checked++;
      if (r < need - 0.005) bad.push(`«${t.textContent.trim().slice(0, 32)}» ${r.toFixed(2)}:1 < ${need} (${cs.color} на rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)}), ${size}px)`);
    }
    return { checked, bad };
  }, scope);
}

// Светлая тема: яркий лайм #C8FF2E (rgb 200,255,46) не появляется ни в одном видимом элементе (решение владельца
// 2026-12-13: весь акцент — тёмный лайм). Смотрит color, background-color, border-*-color, outline, fill, stroke,
// а также градиенты и тени (color-mix даёт color(srgb …)), у элементов и их ::before / ::after.
// [data-specimen="dark"] — образец тёмной палитры в стайлгайде, пропускается.
export function brightLimeAudit(page, scope = 'body') {
  return page.evaluate((scope) => {
    const near = (r, g, b) => Math.abs(r - 200) <= 3 && Math.abs(g - 255) <= 3 && Math.abs(b - 46) <= 3;
    const hasLime = (str) => {
      if (!str || str === 'none') return false;
      for (const m of str.matchAll(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/g)) if (near(+m[1], +m[2], +m[3])) return true;
      for (const m of str.matchAll(/color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)/g)) if (near(m[1] * 255, m[2] * 255, m[3] * 255)) return true;
      return false;
    };
    const props = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
      'outlineColor', 'fill', 'stroke', 'backgroundImage', 'boxShadow', 'textShadow'];
    const bad = [];
    const root = document.querySelector(scope) || document.body;
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el.closest('[data-specimen="dark"], [hidden], #fatal')) continue;
      if (!el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      for (const pseudo of [null, '::before', '::after']) {
        const s = pseudo ? getComputedStyle(el, pseudo) : cs;
        if (pseudo && (s.content === 'none' || s.content === 'normal')) continue;
        for (const p of props) {
          if (p === 'outlineColor' && s.outlineStyle === 'none') continue;
          if (/^border.*Color$/.test(p) && s[p.replace('Color', 'Width')] === '0px') continue;
          if (p === 'color' && pseudo === null && !el.textContent.trim() && el.tagName !== 'svg' && !el.closest('svg')) continue;
          if (hasLime(s[p])) {
            const id = el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (el.classList.length ? `.${[...el.classList].join('.')}` : '');
            bad.push(`${id}${pseudo || ''} ${p}: ${s[p].slice(0, 80)}`);
            break;
          }
        }
      }
      if (bad.length > 12) break;
    }
    return bad;
  }, scope);
}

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

async function openMenu(page) {
  await page.locator(MENU_BTN).click();
  await page.waitForSelector('[data-theme-switch]', { state: 'visible', timeout: 3000 });
  await page.waitForTimeout(650); // морфинг капсулы и появление пунктов
}
async function closeMenu(page) {
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-theme-switch]', { state: 'detached', timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(700);
}
// Ждёт, пока закончатся конечные анимации и переходы (кроссфейд темы, смена цвета кнопок).
// Время не фиксированное: с программным WebGL кадры в headless медленные.
export const settle = (page) => page.waitForFunction(() => document.getAnimations()
  .every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 5000 }).catch(() => {});
const waitTheme = (page, theme) => page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme, { timeout: 5000 }).catch(() => {});
const pick = async (page, mode, expect) => {
  await page.locator(`[data-theme-switch] [data-theme-mode="${mode}"]`).click();
  if (expect) await waitTheme(page, expect);
  await page.waitForTimeout(100);
  await settle(page);
};

export async function themeTests(page, ctx) {
  const fails = [];
  const s0 = await state(page);
  if (s0.theme !== 'dark') fails.push(`colorScheme dark, режим по умолчанию: data-theme = ${s0.theme}, нужна dark`);
  if (s0.mode !== 'system') fails.push(`режим по умолчанию: data-theme-mode = ${s0.mode}, нужен system`);

  if (await page.locator('[data-theme-switch]').count()) fails.push('переключатель темы виден в закрытой капсуле');
  if (!(await page.locator(MENU_BTN).count())) return [...fails, `нет кнопки меню ${MENU_BTN}`];

  // Тёмная тема: текст читается (на открытом меню и на странице).
  const dark = await contrastAudit(page);
  for (const b of dark.bad) fails.push(`тёмная тема, контраст: ${b}`);

  await openMenu(page);
  const sw = page.locator('[data-theme-switch]');
  if ((await sw.locator('[data-theme-mode]').count()) !== 3) fails.push('в [data-theme-switch] не три кнопки [data-theme-mode]');
  const nearLang = await page.evaluate(() => {
    const a = document.querySelector('[data-theme-switch]'), b = document.querySelector('[role=dialog] [data-lang-switch]');
    return !!(a && b && a.parentElement === b.parentElement);
  });
  if (!nearLang) fails.push('переключатель темы не рядом с RU/EN в раскрытом меню');

  await pick(page, 'light', 'light');
  const s1 = await state(page);
  if (s1.theme !== 'light') fails.push(`после «Светлая»: data-theme = ${s1.theme}`);
  if (s1.stored !== 'light') fails.push(`после «Светлая»: localStorage theme-mode = ${s1.stored}`);
  if (!(await sw.locator('[data-theme-mode="light"][aria-pressed="true"]').count())) fails.push('кнопка «Светлая» не отмечена aria-pressed');
  if (s1.light < 0.85) fails.push(`светлая тема: фон body тёмный (${s1.bodyBg})`);
  if (s1.htmlBg !== s1.bodyBg || s1.rootBg !== s1.bodyBg) fails.push(`светлая тема: фон html/body/#root разный (${s1.htmlBg} / ${s1.bodyBg} / ${s1.rootBg})`);
  if (!/light/.test(s1.scheme)) fails.push(`светлая тема: color-scheme у html = ${s1.scheme}`);
  const menuLight = await contrastAudit(page, '[role=dialog]');
  for (const b of menuLight.bad) fails.push(`светлая тема, меню, контраст: ${b}`);
  const lime = !ARCHIVE.includes(ctx.name);
  if (lime) for (const b of await brightLimeAudit(page)) fails.push(`светлая тема, меню открыто, яркий лайм: ${b}`);
  await closeMenu(page);
  if (lime) for (const b of await brightLimeAudit(page)) fails.push(`светлая тема, яркий лайм: ${b}`);
  const light = await contrastAudit(page);
  if (light.checked < 5) fails.push(`светлая тема: проверено всего ${light.checked} текстовых элементов`);
  for (const b of light.bad) fails.push(`светлая тема, контраст: ${b}`);
  if (ctx.shot) {
    await page.evaluate(() => document.activeElement?.blur());
    await ctx.shot(`${ctx.name}-light-${ctx.vp.name}`);
  }

  // Выбор запоминается и применяется до первой отрисовки (inline-скрипт в <head>).
  await page.goto(ctx.url, { waitUntil: 'domcontentloaded' });
  const early = await page.evaluate(() => {
    let stored = null;
    try { stored = localStorage.getItem('theme-mode'); } catch { /* нет хранилища */ }
    return { theme: document.documentElement.dataset.theme, stored, ready: 'ready' in document.body.dataset, state: document.readyState };
  });
  if (early.theme !== 'light') fails.push(`после перезагрузки к DOMContentLoaded data-theme = ${early.theme}, нужна light (вспышка темы; ${JSON.stringify(early)})`);
  await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 }).catch(() => fails.push('после перезагрузки нет body[data-ready]'));
  await page.waitForTimeout(900);

  await openMenu(page);
  await pick(page, 'dark', 'dark');
  if ((await state(page)).theme !== 'dark') fails.push('после «Тёмная» data-theme не dark');
  await pick(page, 'system', 'dark');
  const s3 = await state(page);
  if (s3.theme !== 'dark' || s3.stored !== 'system') fails.push(`после «Система» при тёмной системе: data-theme = ${s3.theme}, хранится ${s3.stored}`);
  await closeMenu(page);

  // Система светлая, режим не выбран: светлая тема сразу, без вспышки.
  const sys = await ctx.open({ colorScheme: 'light' });
  try {
    await sys.page.goto(ctx.url, { waitUntil: 'domcontentloaded' });
    const t = await sys.page.evaluate(() => document.documentElement.dataset.theme);
    if (t !== 'light') fails.push(`colorScheme light, режим «Система»: data-theme = ${t} к DOMContentLoaded`);
    await sys.page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 });
    await sys.page.waitForTimeout(600);
    // Система меняется на лету: тема следует за ней.
    await sys.page.emulateMedia({ colorScheme: 'dark' });
    await waitTheme(sys.page, 'dark');
    const t2 = await sys.page.evaluate(() => document.documentElement.dataset.theme);
    if (t2 !== 'dark') fails.push(`режим «Система»: после смены системы на тёмную data-theme = ${t2}`);
    fails.push(...sys.errors.map((e) => `colorScheme light: ${e}`));
  } finally { await sys.close(); }
  return fails;
}
