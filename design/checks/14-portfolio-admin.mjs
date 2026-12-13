// Проверки 14-portfolio-admin: раздел «Портфолио» в кабинете — список работ, форма, порядок, показ на сайте.
import { shellThemeTests, shellNavTests, skeletonMatches, dragFirstOntoSecond } from './_shell.mjs';

export const required = [
  '[data-shell-sidebar]',
  '[data-shell-sidebar] a[href*="14-portfolio-admin"][aria-current="page"]',
  ['[data-work-item]', 3],
  '[data-work-item] [data-drag-handle]',
  '[data-work-item] [data-work-visible][role="switch"]',
  '[data-work-add]',
  'html[data-theme]',
];

const FORM = '[data-work-form]';

// «Добавить работу» открывает форму со всеми полями из брифа, превью следует за вводом,
// пустое название даёт ошибку, сохранение добавляет работу в список.
async function addWork(page, ctx) {
  const fails = [];
  const n0 = await page.locator('[data-work-item]').count();
  await page.locator('[data-work-add]').click();
  try { await page.waitForSelector(FORM, { state: 'visible', timeout: 3000 }); }
  catch { return ['[data-work-add] не открыл [data-work-form]']; }
  await page.waitForTimeout(400);
  const need = {
    'название': `${FORM} input[name="title"]`,
    'тип': `${FORM} [data-field="kind"] input[type="radio"]`,
    'описание': `${FORM} textarea[name="description"]`,
    'обложка': `${FORM} [data-field="cover"] input[type="file"]`,
    'скриншоты': `${FORM} [data-field="shots"] input[type="file"][multiple]`,
    'ссылка': `${FORM} input[name="url"][type="url"]`,
    'показывать на сайте': `${FORM} [data-field="visible"] [role="switch"]`,
    'превью карточки': `${FORM} [data-work-preview]`,
  };
  for (const [label, sel] of Object.entries(need)) if (!(await page.locator(sel).count())) fails.push(`в форме нет поля «${label}» (${sel})`);
  const focusIn = await page.evaluate((f) => !!document.activeElement?.closest(f), FORM);
  if (!focusIn) fails.push('после открытия формы фокус не внутри неё');

  await page.locator(`${FORM} [data-save]`).click();
  await page.waitForTimeout(200);
  const err = await page.locator(`${FORM} [data-field="title"] [data-field-error]`).innerText().catch(() => '');
  if (!err.trim()) fails.push('пустое название: нет ошибки под полем');

  await page.locator(`${FORM} input[name="title"]`).fill('Сайт для мастерской');
  await page.locator(`${FORM} textarea[name="description"]`).fill('Лендинг с записью на занятия.');
  await page.locator(`${FORM} input[name="url"]`).fill('https://masterskaya.example');
  await page.waitForTimeout(150);
  const prev = await page.locator(`${FORM} [data-work-preview]`).innerText();
  if (!prev.includes('Сайт для мастерской')) fails.push('превью карточки не показывает введённое название');
  if (ctx.shot) await ctx.shot(`${ctx.name}-form-${ctx.vp.name}`);
  await page.locator(`${FORM} [data-save]`).click();
  await page.waitForSelector(FORM, { state: 'detached', timeout: 3000 }).catch(() => fails.push('после «Сохранить» форма не закрылась'));
  const titles = await page.locator('[data-work-item]').allInnerTexts();
  if (titles.length !== n0 + 1) fails.push(`после сохранения работ ${titles.length}, ожидалось ${n0 + 1}`);
  if (!titles.some((t) => t.includes('Сайт для мастерской'))) fails.push('новая работа не появилась в списке');
  return fails;
}

// «Изменить» открывает форму с данными этой работы, Escape закрывает и возвращает фокус.
async function editWork(page) {
  const fails = [];
  const item = page.locator('[data-work-item]').first();
  const title = (await item.locator('[data-work-title]').innerText()).trim();
  await item.locator('[data-work-edit]').click();
  try { await page.waitForSelector(FORM, { state: 'visible', timeout: 3000 }); }
  catch { return ['«Изменить» не открыл форму']; }
  const val = await page.locator(`${FORM} input[name="title"]`).inputValue();
  if (val !== title) fails.push(`в форме правки название «${val}», ожидалось «${title}»`);
  if (!(await page.locator(`${FORM} [data-delete]`).count())) fails.push('в форме правки нет «Удалить работу»');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForSelector(FORM, { state: 'detached', timeout: 3000 }).catch(() => fails.push('Escape не закрыл форму'));
  await page.waitForTimeout(200);
  const back = await page.evaluate(() => document.activeElement?.matches('[data-work-edit]') ?? false);
  if (!back) fails.push('после Escape фокус не вернулся на «Изменить»');
  return fails;
}

// Переключатель «Показывать на сайте» в строке меняет aria-checked и счётчик в заголовке.
async function visibility(page) {
  const fails = [];
  const sw = page.locator('[data-work-item]').first().locator('[data-work-visible]');
  const before = await sw.getAttribute('aria-checked');
  const c0 = await page.locator('[data-visible-count]').innerText();
  await sw.click();
  await page.waitForTimeout(250);
  const after = await sw.getAttribute('aria-checked');
  const c1 = await page.locator('[data-visible-count]').innerText();
  if (before === after) fails.push(`переключатель «Показывать на сайте» не сменил aria-checked (${before})`);
  if (c0 === c1) fails.push(`счётчик показанных работ не изменился (${c0})`);
  await sw.click();
  return fails;
}

async function reorder(page) {
  return (await dragFirstOntoSecond(page, '[data-work-item]', 'data-work-item')).fails;
}

export async function test(page, ctx) {
  const fails = [];
  const tests = [
    (p) => shellNavTests(p, ctx, '14-portfolio-admin.html'),
    ...(ctx.reduced ? [] : [(p) => shellThemeTests(p, ctx), () => skeletonMatches(ctx, '[data-work-item]', 3)]),
    visibility, reorder, editWork, addWork,
  ];
  for (const t of tests) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name || 'проверка'} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
