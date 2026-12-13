// Проверки 20-miniapp: экраны Telegram Mini App владельца (заметка, загрузка фото и файлов, лента уведомлений).
// Макет рассчитан на 390; на 1440 приложение стоит колонкой шириной 390 по центру.
// Цвета: CSS-переменные --tg-theme-* (их ставит Telegram) с фолбэком на токены тёмной и светлой темы.
// Эмуляция Telegram: меню «⋯» в шапке, [data-tg-emu] с кнопками [data-tg-emu-mode="off|dark|light"].
import { brightLimeAudit, contrastAudit, settle } from './_theme.mjs';

export const required = [
  'html[data-theme]',
  '[data-tg-app]',
  ['[role=tab][data-tab=notes]', 1, 1],
  ['[role=tab][data-tab=upload]', 1, 1],
  ['[role=tab][data-tab=notifications]', 1, 1],
  ['[data-main-button]', 1, 1],
  ['[data-back-button]', 1, 1],
  ['[data-tg-menu-button]', 1, 1],
];

const TABS = ['notes', 'upload', 'notifications'];
const LIME = 'rgb(200, 255, 46)';
const DARK_LIME = 'rgb(72, 100, 0)'; // светлая тема: весь акцент тёмный лайм

const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);
const bg = (page, sel) => page.$eval(sel, (el) => getComputedStyle(el).backgroundColor);
const token = (page, name) => page.evaluate((n) => {
  // Значение токена, приведённое к rgb() через пробный элемент.
  const p = document.createElement('i');
  p.style.color = getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  document.body.append(p);
  const c = getComputedStyle(p).color;
  p.remove();
  return c;
}, name);

async function openTab(page, id) {
  await page.locator(`[role=tab][data-tab=${id}]`).click();
  await page.waitForTimeout(350);
  await settle(page);
}

// Вкладки: клик показывает свою панель, прячет остальные, aria-selected следует за выбором.
async function tabs(page) {
  const fails = [];
  for (const id of [...TABS].reverse()) {
    await openTab(page, id);
    const sel = await page.getAttribute(`[role=tab][data-tab=${id}]`, 'aria-selected');
    if (sel !== 'true') fails.push(`вкладка ${id}: aria-selected = ${sel}`);
    if (!(await visible(page, `[role=tabpanel][data-panel=${id}]`))) fails.push(`вкладка ${id}: панель [data-panel=${id}] не видна`);
    for (const other of TABS.filter((t) => t !== id)) {
      if (await visible(page, `[role=tabpanel][data-panel=${other}]`)) fails.push(`вкладка ${id}: видна чужая панель ${other}`);
    }
  }
  return fails;
}

// Тема: без Telegram цвета = наши токены; переменные --tg-theme-* их перебивают; лайм держится, пока Telegram не задал button-color.
async function themeVars(page, ctx) {
  const fails = [];
  const app = '[data-tg-app]';
  const appBg0 = await bg(page, app);
  const tokBg = await token(page, '--bg');
  if (appBg0 !== tokBg) fails.push(`без --tg-theme-*: фон приложения ${appBg0}, а токен --bg ${tokBg}`);
  await openTab(page, 'notes');
  await page.fill('[data-panel=notes] textarea', 'проверка цвета');
  await settle(page); // MainButton меняет фон с неактивного на акцент переходом
  const mb0 = await bg(page, '[data-main-button]');
  if (mb0 !== LIME) fails.push(`MainButton без button-color: ${mb0}, нужен лайм ${LIME}`);

  // Telegram прислал свои цвета.
  await page.evaluate(() => {
    const s = document.documentElement.style;
    s.setProperty('--tg-theme-bg-color', '#102030');
    s.setProperty('--tg-theme-button-color', '#3e88f7');
    s.setProperty('--tg-theme-button-text-color', '#ffffff');
  });
  await settle(page);
  const appBg1 = await bg(page, app);
  const mb1 = await bg(page, '[data-main-button]');
  if (appBg1 !== 'rgb(16, 32, 48)') fails.push(`--tg-theme-bg-color не применился к приложению: ${appBg1}`);
  if (mb1 !== 'rgb(62, 136, 247)') fails.push(`--tg-theme-button-color не применился к MainButton: ${mb1}`);
  await page.evaluate(() => {
    const s = document.documentElement.style;
    ['bg', 'button', 'button-text'].forEach((k) => s.removeProperty(`--tg-theme-${k}-color`));
  });
  await settle(page);
  if ((await bg(page, app)) !== appBg0) fails.push('после снятия --tg-theme-* фон не вернулся к токену');

  // Эмуляция светлого Telegram из меню «⋯».
  await page.click('[data-tg-menu-button]');
  await page.waitForSelector('[data-tg-emu]', { state: 'visible', timeout: 2000 });
  await page.click('[data-tg-emu] [data-tg-emu-mode=light]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(150);
  await settle(page);
  const emu = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    tgBg: document.documentElement.style.getPropertyValue('--tg-theme-bg-color').trim(),
  }));
  if (emu.theme !== 'light') fails.push(`эмуляция «светлый Telegram»: data-theme = ${emu.theme}`);
  if (!emu.tgBg) fails.push('эмуляция «светлый Telegram» не задала --tg-theme-bg-color');
  const mbL = await bg(page, '[data-main-button]');
  if (mbL !== DARK_LIME) fails.push(`светлый Telegram без button-color: MainButton ${mbL}, нужен тёмный лайм ${DARK_LIME}`);
  if (await visible(page, '[data-tg-emu]')) fails.push('меню эмуляции не закрылось после выбора');
  return fails;
}

// Контраст текста на всех трёх вкладках в текущей теме.
async function contrastAll(page, label) {
  const fails = [];
  for (const id of TABS) {
    await openTab(page, id);
    const r = await contrastAudit(page, '[data-tg-app]');
    if (r.checked < 6) fails.push(`${label}, ${id}: проверено всего ${r.checked} текстов`);
    for (const b of r.bad) fails.push(`${label}, ${id}, контраст: ${b}`);
    if (await page.evaluate(() => document.documentElement.dataset.theme === 'light')) {
      for (const b of await brightLimeAudit(page)) fails.push(`${label}, ${id}, яркий лайм: ${b}`);
    }
  }
  return fails;
}

async function shots(page, ctx, prefix) {
  if (!ctx.shot) return;
  await page.evaluate(() => document.activeElement?.blur());
  for (const id of TABS) {
    await openTab(page, id);
    const name = id === 'notes' ? `${ctx.name}${prefix}-${ctx.vp.name}` : `${ctx.name}${prefix}-${id}-${ctx.vp.name}`;
    if (id === 'notes' && !prefix) continue; // основной скриншот снимает check.mjs
    await ctx.shot(name);
  }
}

// Заметка: MainButton неактивна без текста, сохраняет заметку в «Недавние» и очищает поле.
async function note(page) {
  const fails = [];
  await openTab(page, 'notes');
  const mb = page.locator('[data-main-button]');
  await page.fill('[data-panel=notes] textarea', '');
  if (!(await mb.isDisabled())) fails.push('MainButton активна при пустой заметке');
  // Неактивная MainButton нейтральная: не полупрозрачный акцент, а серая подложка с читаемой подписью.
  const off = await mb.evaluate((el) => { const cs = getComputedStyle(el); return { bg: cs.backgroundColor, op: cs.opacity }; });
  if (off.bg === LIME || off.bg === DARK_LIME || off.op !== '1') fails.push(`неактивная MainButton не нейтральная: фон ${off.bg}, opacity ${off.op}`);
  const before = await page.locator('[data-panel=notes] [data-note]').count();
  const text = 'Проверка: позвонить в четверг';
  await page.fill('[data-panel=notes] textarea', text);
  if (await mb.isDisabled()) fails.push('MainButton не включилась после ввода текста');
  await mb.click();
  await page.waitForTimeout(500);
  const after = await page.locator('[data-panel=notes] [data-note]').count();
  if (after !== before + 1) fails.push(`после сохранения заметок ${after}, ожидалось ${before + 1}`);
  const first = await page.locator('[data-panel=notes] [data-note]').first().innerText().catch(() => '');
  if (!first.includes(text)) fails.push('новая заметка не первая в списке');
  if ((await page.inputValue('[data-panel=notes] textarea')) !== '') fails.push('поле не очистилось после сохранения');
  if (!(await visible(page, '[role=status][data-toast]'))) fails.push('нет подтверждения сохранения [data-toast]');
  return fails;
}

// Загрузка: только фото и файлы, документы отправляются в дашборд; прогресс полосой, без спиннера.
async function upload(page) {
  const fails = [];
  await openTab(page, 'upload');
  const panel = page.locator('[data-panel=upload]');
  const kinds = await panel.locator('[data-pick]').evaluateAll((els) => els.map((e) => e.dataset.pick));
  if (kinds.sort().join(',') !== 'file,photo') fails.push(`способы загрузки: ${kinds.join(', ')}, нужны только photo и file`);
  if (!(await panel.locator('[data-docs-note] a[href*="11-dashboard"]').count())) fails.push('нет пометки, что документы загружаются через дашборд (ссылка на 11-dashboard)');
  if (await panel.locator('[data-pick=doc], [data-pick=document]').count()) fails.push('в Mini App есть загрузка документов');

  const before = await panel.locator('[data-upload-item]').count();
  await panel.locator('[data-pick=photo] input[type=file]').setInputFiles({ name: 'IMG_3001.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(180000, 1) });
  await page.waitForTimeout(200);
  const after = await panel.locator('[data-upload-item]').count();
  if (after !== before + 1) fails.push(`выбранное фото не встало в очередь (${before} → ${after})`);
  const mb = page.locator('[data-main-button]');
  if (await mb.isDisabled()) fails.push('MainButton загрузки неактивна при файлах в очереди');
  await mb.click();
  await page.waitForTimeout(400);
  const bars = await panel.locator('[role=progressbar][aria-valuenow]').count();
  if (!bars) fails.push('во время загрузки нет полосы прогресса [role=progressbar]');
  const spin = await page.evaluate(() => {
    const anims = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity
      && !a.effect.target?.closest?.('.bone, [data-skeleton]'));
    return anims.length + document.querySelectorAll('[class*=spin], [data-spinner]').length;
  });
  if (spin) fails.push(`найдено ${spin} бесконечных анимаций или спиннеров вне скелетона`);
  await page.waitForFunction(() => !document.querySelector('[data-panel=upload] [data-upload-item][data-state=uploading], [data-panel=upload] [data-upload-item][data-state=queued]'), null, { timeout: 12000 })
    .catch(() => fails.push('загрузка не завершилась за 12 с'));
  return fails;
}

// Лента: открыть уведомление показывает BackButton, BackButton возвращает к ленте и прячется.
async function feed(page) {
  const fails = [];
  await openTab(page, 'notifications');
  if (await visible(page, '[data-back-button]')) fails.push('BackButton виден в ленте до открытия уведомления');
  const items = page.locator('[data-panel=notifications] [data-notification]');
  if ((await items.count()) < 4) fails.push(`в ленте ${await items.count()} уведомлений, нужно не меньше 4`);
  await items.first().click();
  await page.waitForTimeout(400);
  if (!(await visible(page, '[data-back-button]'))) fails.push('после открытия уведомления BackButton не виден');
  if (!(await visible(page, '[data-notification-detail]'))) fails.push('не открылась карточка уведомления [data-notification-detail]');
  await page.click('[data-back-button]');
  await page.waitForTimeout(400);
  if (await visible(page, '[data-back-button]')) fails.push('после «Назад» BackButton не спрятался');
  if (!(await visible(page, '[data-panel=notifications] [data-notification]'))) fails.push('после «Назад» лента не вернулась');
  return fails;
}

// Колонка 390: на 1440 приложение не шире 390 и стоит по центру.
async function column(page, ctx) {
  const r = await page.locator('[data-tg-app]').boundingBox();
  if (!r) return ['[data-tg-app] не виден'];
  if (ctx.vp.width <= 430) return r.width < ctx.vp.width - 1 ? [`на ${ctx.vp.name} приложение уже экрана: ${r.width}`] : [];
  const fails = [];
  if (r.width > 391) fails.push(`на ${ctx.vp.name} ширина приложения ${r.width}, нужно 390`);
  const off = Math.abs(r.x + r.width / 2 - ctx.vp.width / 2);
  if (off > 1) fails.push(`на ${ctx.vp.name} колонка смещена от центра на ${off.toFixed(1)} px`);
  return fails;
}

// Скелетон при открытии: до data-ready виден [data-skeleton].
async function skeleton(ctx) {
  const s = await ctx.open();
  try {
    await s.page.goto(ctx.url, { waitUntil: 'commit' });
    const seen = await s.page.waitForSelector('[data-skeleton]', { state: 'attached', timeout: 15000 }).then(() => true, () => false);
    const ready = await s.page.evaluate(() => 'ready' in document.body.dataset);
    const fails = [];
    if (!seen) fails.push('при открытии не было [data-skeleton]');
    else if (ready) fails.push('[data-skeleton] виден уже после data-ready');
    return [...fails, ...s.errors.map((e) => `скелетон: ${e}`)];
  } finally { await s.close(); }
}

export async function test(page, ctx) {
  const fails = [];
  const run = async (fn, ...a) => {
    try { fails.push(...(await fn(...a))); } catch (e) { fails.push(`${fn.name} упала: ${e.message.split('\n')[0]}`); }
  };
  await run(column, page, ctx);
  await run(tabs, page, ctx);
  if (ctx.reduced) return fails;
  await run(skeleton, ctx);
  await run(contrastAll, page, 'тёмная (токены)');
  await shots(page, ctx, '');
  await run(feed, page);
  await run(note, page);
  await run(upload, page);
  await run(themeVars, page, ctx); // оставляет страницу в эмуляции светлого Telegram
  await run(contrastAll, page, 'светлый Telegram');
  await shots(page, ctx, '-light');
  // Тёмный Telegram (свои нейтральные цвета, лайм не задан).
  await run(async () => {
    await page.click('[data-tg-menu-button]');
    await page.click('[data-tg-emu] [data-tg-emu-mode=dark]');
    await page.waitForTimeout(400);
    await settle(page);
    const f = await contrastAll(page, 'тёмный Telegram');
    if (ctx.shot && ctx.vp.name === '390') { await openTab(page, 'notes'); await ctx.shot(`${ctx.name}-tgdark-${ctx.vp.name}`); }
    return f;
  });
  return fails;
}
