// Проверки 13-knowledge: база знаний в кабинете (AppShell), визуал Notion, в коде будет BlockNote core.
// Дерево страниц (на 390 шторкой), редактор блоков, slash-меню, ручка блока, поиск по Cmd/Ctrl+K, статус «Сохранено».
import { shellThemeTests, shellNavTests, skeletonMatches } from './_shell.mjs';

export const required = [
  '[data-shell-sidebar]',
  '[data-shell-sidebar] a[href*="13-knowledge"][aria-current="page"]',
  '[data-page-tree]',
  '[data-page-tree] ul ul ul li',
  '[data-tree-toggle]',
  '[data-editor] [contenteditable]',
  ['[data-editor] [data-block]', 8],
  '[data-block-menu]',
  '[data-block-menu] [data-drag-handle]',
  '[data-page-cover]',
  '[data-page-icon]',
  '[data-block-type="check"] [role="checkbox"]',
  '[data-block-type="quote"]',
  '[data-block-type="code"]',
  '[data-block-type="image"]',
  '[data-block-type="page"]',
  '[data-save-status]',
  'html[data-theme]',
];

const SLASH = '[data-slash-menu]';
const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);
const inView = (page, sel, vw) => page.locator(sel).first().evaluate((e, vw) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.left >= -1 && r.right <= vw + 1;
}, vw).catch(() => false);

// Дерево: вложенность от 3 уровней видна; на 1440 колонка сворачивается, на 390 открывается шторкой.
async function tree(page, ctx) {
  const fails = [];
  const toggle = page.locator('[data-tree-toggle]');
  const deep = '[data-page-tree] ul ul ul li';
  if (ctx.vp.name === '1440') {
    if (!(await visible(page, deep))) fails.push('на 1440 не видна страница третьего уровня в дереве');
    await toggle.click();
    await page.waitForTimeout(450);
    if (await visible(page, '[data-page-tree]')) fails.push('после сворачивания дерево страниц всё ещё видно');
    if ((await toggle.getAttribute('aria-expanded')) !== 'false') fails.push('кнопка дерева после сворачивания не aria-expanded="false"');
    await toggle.click();
    await page.waitForTimeout(450);
    if (!(await visible(page, deep))) fails.push('после разворачивания дерево не вернулось');
    return fails;
  }
  if (await inView(page, '[data-page-tree]', ctx.vp.width) && await visible(page, '[data-page-tree]')) fails.push('на 390 дерево видно без шторки');
  await toggle.click();
  await page.waitForTimeout(500);
  if (!(await visible(page, deep))) fails.push('на 390 шторка не показала вложенные страницы');
  if (!(await inView(page, '[data-page-tree]', ctx.vp.width))) fails.push('на 390 шторка с деревом выходит за экран');
  if (ctx.shot) await ctx.shot(`${ctx.name}-tree-${ctx.vp.name}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  if (await visible(page, '[data-page-tree]') && await inView(page, '[data-page-tree]', ctx.vp.width)) fails.push('Escape не закрыл шторку дерева');
  if (!(await page.evaluate(() => document.activeElement?.matches('[data-tree-toggle]')))) fails.push('после закрытия шторки фокус не на кнопке дерева');
  return fails;
}

// Slash-меню: «/» в пустом блоке открывает меню с пунктами, стрелки двигают выбор, Escape закрывает,
// поиск по тексту после «/» и Enter вставляет блок.
async function slash(page, ctx) {
  const fails = [];
  const empty = page.locator('[data-editor] [data-block]').last().locator('[contenteditable]');
  await empty.scrollIntoViewIfNeeded();
  await empty.click();
  await page.keyboard.type('/');
  try { await page.waitForSelector(SLASH, { state: 'visible', timeout: 3000 }); }
  catch { return ['«/» в пустом блоке не открыл [data-slash-menu]']; }
  const labels = await page.locator(`${SLASH} [role="option"]`).allInnerTexts();
  for (const l of ['Заголовок', 'Список', 'Цитата', 'Код', 'Изображение', 'Чек-лист', 'Страница']) {
    if (!labels.some((t) => t.includes(l))) fails.push(`в slash-меню нет пункта «${l}»`);
  }
  if (await page.locator(SLASH).first().evaluate((e) => e.getBoundingClientRect().right > window.innerWidth + 1)) fails.push('slash-меню выходит за правый край');
  await page.waitForTimeout(250);
  if (ctx.shot) await ctx.shot(`${ctx.name}-slash-${ctx.vp.name}`);
  const sel = () => page.locator(`${SLASH} [role="option"][aria-selected="true"]`).innerText().catch(() => '');
  const s0 = await sel();
  await page.keyboard.press('ArrowDown');
  const s1 = await sel();
  if (!s0 || s0 === s1) fails.push(`стрелка вниз не сдвинула выбор в slash-меню (${s0} → ${s1})`);
  await page.keyboard.press('Escape');
  await page.waitForSelector(SLASH, { state: 'detached', timeout: 2000 }).catch(() => fails.push('Escape не закрыл slash-меню'));
  await page.keyboard.press('Backspace');

  const quotes = await page.locator('[data-block-type="quote"]').count();
  await page.keyboard.type('/цит');
  await page.waitForTimeout(150);
  const opts = await page.locator(`${SLASH} [role="option"]`).allInnerTexts();
  if (opts.length !== 1 || !opts[0].includes('Цитата')) fails.push(`фильтр «/цит» оставил: ${opts.map((t) => t.split('\n')[0]).join(', ')}`);
  await page.keyboard.press('Enter');
  await page.waitForSelector(SLASH, { state: 'detached', timeout: 2000 }).catch(() => fails.push('после Enter slash-меню не закрылось'));
  const q2 = await page.locator('[data-block-type="quote"]').count();
  if (q2 !== quotes + 1) fails.push(`Enter в slash-меню не вставил цитату: было ${quotes}, стало ${q2}`);
  const focusQuote = await page.evaluate(() => !!document.activeElement?.closest('[data-block-type="quote"]'));
  if (!focusQuote) fails.push('после вставки цитаты фокус не в новом блоке');
  await page.keyboard.type('Новая цитата');
  const txt = await page.locator('[data-block-type="quote"]').last().innerText();
  if (!txt.includes('Новая цитата') || txt.includes('/')) fails.push(`текст новой цитаты: «${txt}»`);

  // «Страница» добавляет вложенную страницу в дерево.
  await page.keyboard.press('Enter');
  await page.keyboard.type('/стр');
  await page.waitForSelector(SLASH, { state: 'visible', timeout: 2000 }).catch(() => {});
  const n0 = await page.locator('[data-page-tree] li').count();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const n1 = await page.locator('[data-page-tree] li').count();
  if (n1 !== n0 + 1) fails.push(`«Страница» из slash-меню не добавила страницу в дерево (${n0} → ${n1})`);
  return fails;
}

// Перетаскивание за ручку первого блока на одну позицию вниз. Блоки разной высоты, поэтому сдвиг
// чуть больше половины второго блока (dragFirstOntoSecond из _shell.mjs рассчитан на виджеты одной высоты).
async function dragOneDown(page) {
  const items = page.locator('[data-editor] [data-block]');
  const ids = () => items.evaluateAll((els) => els.map((e) => e.dataset.block));
  const before = await ids();
  const first = items.first();
  await first.hover();
  const h = await first.locator('[data-drag-handle]').boundingBox();
  const second = await items.nth(1).boundingBox();
  const x = h.x + h.width / 2, y = h.y + h.height / 2, dy = second.height / 2 + 12;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(x, y + (dy * i) / 12); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.waitForTimeout(500);
  const after = await ids();
  return after[0] === before[1] && after[1] === before[0] ? [] : [`перетаскивание первого блока на одну позицию: ${before.slice(0, 3)} → ${after.slice(0, 3)}`];
}

// Ручка блока: видна при наведении, перетаскивание меняет порядок, клик открывает меню действий.
async function blocks(page) {
  const fails = [];
  await page.evaluate(() => window.scrollTo(0, 0));
  const first = page.locator('[data-editor] [data-block]').first();
  await first.hover();
  await page.waitForTimeout(250);
  const op = await first.locator('[data-block-menu]').evaluate((e) => Number(getComputedStyle(e).opacity));
  if (op < 0.9) fails.push(`ручка блока при наведении почти не видна (opacity ${op})`);
  fails.push(...(await dragOneDown(page)));

  const handle = page.locator('[data-editor] [data-block]').first().locator('[data-drag-handle]');
  await page.locator('[data-editor] [data-block]').first().hover();
  await handle.click();
  try { await page.waitForSelector('[data-block-actions]', { state: 'visible', timeout: 2000 }); }
  catch { return [...fails, 'клик по ручке не открыл меню блока [data-block-actions]']; }
  const n = await page.locator('[data-editor] [data-block]').count();
  await page.locator('[data-block-actions] [data-action="duplicate"]').click();
  await page.waitForTimeout(300);
  if ((await page.locator('[data-editor] [data-block]').count()) !== n + 1) fails.push('«Дублировать» не добавил блок');

  const box = page.locator('[data-block-type="check"] [role="checkbox"][aria-checked="false"]').first();
  const before = await page.locator('[data-check-progress]').innerText().catch(() => '');
  await box.click();
  await page.waitForTimeout(100);
  const after = await page.locator('[data-check-progress]').innerText().catch(() => '');
  if (before === after) fails.push(`отметка в чек-листе не поменяла прогресс («${before}»)`);
  return fails;
}

// Поиск: Ctrl+K открывает оверлей с фокусом в поле, находит по тексту, Enter открывает страницу, Escape закрывает.
async function search(page, ctx) {
  const fails = [];
  await page.locator('[data-editor] h1[contenteditable]').click();
  await page.keyboard.press('Control+k');
  try { await page.waitForSelector('[data-search]', { state: 'visible', timeout: 2000 }); }
  catch { return ['Ctrl+K не открыл поиск [data-search]']; }
  if (!(await page.evaluate(() => document.activeElement?.matches('[data-search] input')))) fails.push('после Ctrl+K фокус не в поле поиска');
  await page.keyboard.type('письм');
  await page.waitForTimeout(250);
  if (ctx.shot) await ctx.shot(`${ctx.name}-search-${ctx.vp.name}`);
  const first = await page.locator('[data-search] [role="option"]').first().innerText().catch(() => '');
  if (!first.includes('Шаблон письма')) fails.push(`поиск «письм»: первый результат «${first.split('\n')[0]}»`);
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-search]', { state: 'detached', timeout: 2000 }).catch(() => fails.push('Enter не закрыл поиск'));
  await page.waitForTimeout(400);
  const title = await page.locator('[data-editor] h1').innerText();
  if (!title.includes('Шаблон письма')) fails.push(`Enter в поиске не открыл страницу, заголовок «${title}»`);

  await page.locator('[data-search-open]').click();
  await page.waitForSelector('[data-search]', { state: 'visible', timeout: 2000 }).catch(() => fails.push('кнопка поиска не открыла оверлей'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-search]', { state: 'detached', timeout: 2000 }).catch(() => fails.push('Escape не закрыл поиск'));
  if (!(await page.evaluate(() => document.activeElement?.matches('[data-search-open]')))) fails.push('после Escape фокус не вернулся на кнопку поиска');
  return fails;
}

// Сохранение: после правки статус «Сохранено» со временем, без спиннера.
async function saving(page) {
  const fails = [];
  const st = page.locator('[data-save-status]');
  if (!/Сохранено.*\d{1,2}:\d{2}/.test(await st.innerText())) fails.push(`статус при открытии: «${await st.innerText()}»`);
  await page.locator('[data-editor] [data-block] [contenteditable]').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' правка');
  await page.waitForTimeout(1200);
  const t = await st.innerText();
  if (!/Сохранено.*\d{1,2}:\d{2}/.test(t)) fails.push(`после правки статус «${t}»`);
  if (await page.locator('[role="progressbar"], .spinner').count()) fails.push('на странице есть спиннер');
  return fails;
}

export async function test(page, ctx) {
  const fails = [];
  const tests = [
    (p) => shellNavTests(p, ctx, '13-knowledge.html'),
    tree, saving, blocks, slash, search,
    ...(ctx.reduced ? [] : [(p) => shellThemeTests(p, ctx), () => skeletonMatches(ctx, '[data-sk-match]', 3)]),
  ];
  for (const t of tests) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name || 'проверка'} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
