// Проверки 11-dashboard: главная панель кабинета на AppShell, виджеты перетаскиваются через Reorder.
import { shellThemeTests, shellNavTests, skeletonMatches, dragFirstOntoSecond } from './_shell.mjs';

export const required = [
  '[data-shell-sidebar]',
  ['[data-widget]', 4],
  '[data-widget="clicks"]',
  '[data-widget="docs"]',
  '[data-widget="notes"]',
  '[data-widget="upload"]',
  '[data-widget="bot"]',
  '[data-edit-layout]',
  '[data-shell-sidebar] a[href*="14-portfolio-admin"]',
  'html[data-theme]',
];

// Виджеты разного размера: не меньше трёх разных пар ширина × высота.
async function sizes(page) {
  const s = await page.locator('[data-widget]').evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return `${Math.round(r.width)}x${Math.round(r.height)}`;
  }));
  return new Set(s).size >= 3 ? [] : [`виджеты почти одного размера: ${s.join(', ')}`];
}

// Клики по «Заказать»: переключатель 7 и 30 дней меняет число столбцов графика.
async function clicksRange(page) {
  const fails = [];
  const bars = () => page.locator('[data-widget="clicks"] [data-bar]').count();
  const n7 = await bars();
  await page.locator('[data-widget="clicks"] [data-range="30"]').click();
  await page.waitForTimeout(350);
  const n30 = await bars();
  if (n7 !== 7 || n30 !== 30) fails.push(`график кликов: 7 дней → ${n7} столбцов, 30 дней → ${n30}`);
  if ((await page.locator('[data-widget="clicks"] [data-range="30"]').getAttribute('aria-pressed')) !== 'true') fails.push('кнопка «30 дней» не отмечена aria-pressed');
  await page.locator('[data-widget="clicks"] [data-range="7"]').click();
  await page.waitForTimeout(200);
  return fails;
}

// Режим правки: перетаскивание первого виджета на место второго меняет порядок в DOM,
// «Добавить блок» открывает выбор, выбранный тип добавляется, «Готово» возвращает сетку.
async function editLayout(page, ctx) {
  const fails = [];
  await page.locator('[data-edit-layout]').click();
  try { await page.waitForSelector('[data-editing]', { state: 'attached', timeout: 3000 }); }
  catch { return ['[data-edit-layout] не включил режим правки [data-editing]']; }
  await page.waitForTimeout(450);
  if (ctx.shot) await ctx.shot(`${ctx.name}-edit-${ctx.vp.name}`);
  const drag = await dragFirstOntoSecond(page, '[data-widget]', 'data-widget');
  fails.push(...drag.fails);

  // Клавиатура: Alt+стрелка вниз на ручке переносит виджет на одну позицию.
  const ids = () => page.locator('[data-widget]').evaluateAll((els) => els.map((e) => e.dataset.widget));
  const k0 = await ids();
  await page.locator('[data-widget]').first().locator('[data-drag-handle]').focus();
  await page.keyboard.press('Alt+ArrowDown');
  await page.waitForTimeout(400);
  const k1 = await ids();
  if (k1[1] !== k0[0]) fails.push(`Alt+↓ на ручке не перенёс виджет: ${k0.join(',')} → ${k1.join(',')}`);

  const count = await page.locator('[data-widget]').count();
  await page.locator('[data-widget-add]').click();
  try { await page.waitForSelector('[data-widget-picker]', { state: 'visible', timeout: 3000 }); }
  catch { return [...fails, '«Добавить блок» не открыл [data-widget-picker]']; }
  const opts = page.locator('[data-widget-picker] [data-widget-type]');
  if ((await opts.count()) < 3) fails.push(`в выборе блоков ${await opts.count()} типов, нужно 3–4`);
  await page.waitForTimeout(300);
  if (ctx.shot) await ctx.shot(`${ctx.name}-picker-${ctx.vp.name}`);
  await opts.first().click();
  await page.waitForSelector('[data-widget-picker]', { state: 'detached', timeout: 3000 }).catch(() => fails.push('после выбора блока окно выбора не закрылось'));
  const added = await page.locator('[data-widget]').count();
  if (added !== count + 1) fails.push(`после добавления блока виджетов ${added}, ожидалось ${count + 1}`);

  // Escape закрывает выбор и возвращает фокус на «Добавить блок».
  await page.locator('[data-widget-add]').click();
  await page.waitForSelector('[data-widget-picker]', { state: 'visible', timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-widget-picker]', { state: 'detached', timeout: 3000 }).catch(() => fails.push('Escape не закрыл выбор блоков'));
  const back = await page.evaluate(() => document.activeElement?.matches('[data-widget-add]') ?? false);
  if (!back) fails.push('после Escape фокус не вернулся на «Добавить блок»');

  const order = await ids();
  await page.locator('[data-edit-layout]').click();
  await page.waitForSelector('[data-editing]', { state: 'detached', timeout: 3000 }).catch(() => fails.push('«Готово» не выключил режим правки'));
  await page.waitForTimeout(500);
  const grid = await ids();
  if (grid.join() !== order.join()) fails.push(`после «Готово» порядок в сетке другой: ${order.join(',')} → ${grid.join(',')}`);
  return fails;
}

export async function test(page, ctx) {
  const fails = [];
  const tests = [
    sizes,
    (p) => shellNavTests(p, ctx, '11-dashboard.html'),
    clicksRange,
    ...(ctx.reduced ? [] : [(p) => shellThemeTests(p, ctx), () => skeletonMatches(ctx, '[data-widget]', 5)]),
    editLayout,
  ];
  for (const t of tests) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name || 'проверка'} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
