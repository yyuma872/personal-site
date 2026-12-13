// Проверки 12-documents: хранилище документов на AppShell — список и сетка, предпросмотр, поиск, загрузка с прогрессом.
import { shellThemeTests, shellNavTests, skeletonMatches } from './_shell.mjs';

export const required = [
  '[data-shell-sidebar]',
  '[data-shell-sidebar] a[href*="12-documents"][aria-current="page"]',
  ['[data-doc]', 6],
  '[data-doc][data-category="cert"]',
  '[data-doc][data-category="contract"]',
  '[data-doc][data-category="resume"]',
  '[data-upload-drop]',
  '[data-upload-drop] input[type="file"]',
  '[data-encrypted-badge]',
  '[data-doc-search]',
  '[data-doc-view="grid"]',
  'html[data-theme]',
];

const PV = '[data-doc-preview]';
const names = (page) => page.locator('[data-doc]').evaluateAll((els) => els.map((e) => e.querySelector('.doc-name').textContent));

// Закрыть предпросмотр, если открыт (на узких экранах он накрывает список).
async function closePv(page) {
  if (await page.locator(PV).count()) {
    await page.locator('[data-doc-close]').click();
    await page.waitForSelector(PV, { state: 'detached', timeout: 3000 });
  }
}
async function openDoc(page, i) {
  await closePv(page);
  await page.locator('[data-doc]').nth(i).click();
  await page.waitForSelector(PV, { state: 'visible', timeout: 3000 });
  await page.waitForTimeout(350);
}

// Не меньше шести документов трёх разделов, у каждого значок замка, у резюме два файла.
async function content(page) {
  const fails = [];
  const cats = await page.locator('[data-doc]').evaluateAll((els) => els.map((e) => e.dataset.category));
  const n = (c) => cats.filter((x) => x === c).length;
  if (n('cert') < 3 || n('contract') < 3 || n('resume') < 2) fails.push(`разделов: сертификатов ${n('cert')}, договоров ${n('contract')}, резюме ${n('resume')}; нужно 3, 3, 2`);
  const locks = await page.locator('[data-doc] [data-encrypted-badge]').count();
  if (locks !== cats.length) fails.push(`значок замка у ${locks} из ${cats.length} документов`);
  // Подсказка к замку говорит, что название зашифровано.
  await page.locator('[data-doc] [data-encrypted-badge]').first().hover();
  await page.waitForTimeout(300);
  const tip = await page.locator('[data-doc] .tip').first();
  if (!(await tip.isVisible())) fails.push('подсказка к значку замка не появилась по наведению');
  else if (!/название зашифровано/i.test(await tip.innerText())) fails.push(`подсказка замка не говорит «название зашифровано»: «${await tip.innerText()}»`);
  const aria = await page.locator('[data-doc] [data-encrypted-badge]').first().getAttribute('aria-label');
  if (!/название зашифровано/i.test(aria || '')) fails.push('у значка замка нет доступного названия про шифрование названия');
  await page.mouse.move(2, 2);
  return fails;
}

// Клик по документу открывает предпросмотр с метаданными и тремя действиями, Escape закрывает и возвращает фокус.
async function preview(page, ctx) {
  const fails = [];
  if (await page.locator(PV).count()) fails.push('предпросмотр открыт до клика по документу');
  if (!(await page.locator('[data-doc-empty]').count()) && ctx.vp.name === '1440') fails.push('на 1440 до выбора документа нет заглушки [data-doc-empty]');
  const row = page.locator('[data-doc]').first();
  await row.click();
  try { await page.waitForSelector(PV, { state: 'visible', timeout: 3000 }); }
  catch { return [...fails, 'клик по [data-doc] не открыл [data-doc-preview]']; }
  await page.waitForTimeout(400);
  const title = (await page.locator('[data-doc-title]').innerText()).trim();
  if (title !== (await names(page))[0]) fails.push(`в предпросмотре «${title}», в списке «${(await names(page))[0]}»`);
  if ((await row.getAttribute('aria-current')) !== 'true') fails.push('выбранная строка не отмечена aria-current');
  for (const [sel, label] of [['[data-doc-download]', 'Скачать'], ['[data-doc-rename]', 'Переименовать'], ['[data-doc-delete]', 'Удалить']]) {
    if (!(await page.locator(`${PV} ${sel}`).isVisible())) fails.push(`в предпросмотре нет кнопки «${label}»`);
  }
  const meta = await page.locator('[data-doc-meta]').innerText();
  for (const w of ['Размер', 'Загружен', 'Шифрование']) if (!meta.includes(w)) fails.push(`в метаданных нет «${w}»`);
  if (!(await page.locator(`${PV} [data-encrypted-badge]`).count())) fails.push('в предпросмотре нет пометки «зашифровано»');
  const box = await page.locator(PV).boundingBox();
  if (box.x < -1 || box.x + box.width > ctx.vp.width + 1 || box.y < -1 || box.y + box.height > ctx.vp.height + 1)
    fails.push(`предпросмотр вылезает за экран: ${JSON.stringify(box)}`);
  if (ctx.vp.name === '390' && (box.width < ctx.vp.width - 24)) fails.push(`на 390 предпросмотр узкий: ${box.width}`);
  if (ctx.shot) await ctx.shot(`${ctx.name}-preview-${ctx.vp.name}`);
  await page.locator(`${PV} [data-doc-download]`).click();
  await page.waitForSelector('[data-toast]', { state: 'visible', timeout: 2000 }).catch(() => fails.push('«Скачать» не показал сообщение'));
  const msg = await page.locator('[data-toast]').innerText().catch(() => '');
  if (!msg.includes('В макете файл не скачивается')) fails.push(`«Скачать» в макете: тост «${msg}», ждали «В макете файл не скачивается»`);
  await page.keyboard.press('Escape');
  await page.waitForSelector(PV, { state: 'detached', timeout: 3000 }).catch(() => fails.push('Escape не закрыл предпросмотр'));
  await page.waitForTimeout(150);
  if (!(await page.evaluate(() => document.activeElement?.matches('[data-doc]') ?? false))) fails.push('после Escape фокус не вернулся на строку документа');
  return fails;
}

// Ввод в поиск фильтрует список, пустой результат даёт сообщение, чипы раздела сужают список.
async function search(page) {
  const fails = [];
  const all = (await names(page)).length;
  const s = page.locator('[data-doc-search]');
  await s.fill('договор');
  await page.waitForTimeout(250);
  const got = await names(page);
  if (!got.length || got.length >= all) fails.push(`поиск «договор»: ${got.length} из ${all}`);
  if (got.some((n) => !/договор/i.test(n))) fails.push(`в результатах поиска лишнее: ${got.join('; ')}`);
  await s.fill('яяяя');
  await page.waitForTimeout(250);
  if ((await page.locator('[data-doc]').count()) !== 0 || !(await page.locator('[data-doc-none]').count())) fails.push('пустой поиск: нет сообщения «Ничего не нашлось»');
  await s.fill('');
  await page.waitForTimeout(250);
  if ((await page.locator('[data-doc]').count()) !== all) fails.push('после очистки поиска список не вернулся');
  await page.locator('[data-doc-filter="resume"]').click();
  await page.waitForTimeout(250);
  const r = await page.locator('[data-doc]').evaluateAll((els) => els.map((e) => e.dataset.category));
  if (r.length !== 2 || r.some((c) => c !== 'resume')) fails.push(`чип «Резюме» оставил: ${r.join(',')}`);
  if ((await page.locator('[data-doc-filter="resume"]').getAttribute('aria-pressed')) !== 'true') fails.push('чип «Резюме» не отмечен aria-pressed');
  await page.locator('[data-doc-filter="all"]').click();
  await page.waitForTimeout(200);
  return fails;
}

// Переключатель вида: сетка меняет раскладку, список возвращает.
async function views(page, ctx) {
  const fails = [];
  const w = () => page.locator('[data-doc]').first().evaluate((e) => Math.round(e.getBoundingClientRect().width));
  const list = await w();
  await page.locator('[data-doc-view="grid"]').click();
  await page.waitForTimeout(300);
  const grid = await w();
  const cols = await page.locator('[data-doc]').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().x))).size);
  if (grid >= list || cols < 2) fails.push(`сетка не отличается от списка: ширина ${list} → ${grid}, колонок ${cols}`);
  if ((await page.locator('[data-doc-view="grid"]').getAttribute('aria-pressed')) !== 'true') fails.push('«Сетка» не отмечена aria-pressed');
  if (ctx.shot) await ctx.shot(`${ctx.name}-grid-${ctx.vp.name}`);
  await page.locator('[data-doc-view="list"]').click();
  await page.waitForTimeout(250);
  if ((await w()) !== list) fails.push('«Список» не вернул прежнюю раскладку');
  return fails;
}

// Резюме: переключатель «Показывать на сайте» меняет aria-checked и метку «На сайте» в списке; у других документов его нет.
async function resumeSwitch(page) {
  const fails = [];
  await openDoc(page, 0);
  if (await page.locator(`${PV} [data-resume-visible]`).count()) fails.push('переключатель «Показывать на сайте» есть у не-резюме');
  const idx = await page.locator('[data-doc]').evaluateAll((els) => els.findIndex((e) => e.dataset.category === 'resume'));
  await openDoc(page, idx);
  const sw = page.locator(`${PV} [data-resume-visible]`);
  if (!(await sw.count())) return [...fails, 'у резюме нет переключателя «Показывать на сайте»'];
  const chip = () => page.locator('[data-doc][data-category="resume"] [data-site-chip]').count();
  const c0 = await chip(), a0 = await sw.getAttribute('aria-checked');
  await sw.click();
  await page.waitForTimeout(250);
  const a1 = await sw.getAttribute('aria-checked'), c1 = await chip();
  if (a0 === a1) fails.push('переключатель резюме не сменил aria-checked');
  if (c0 === c1) fails.push('метка «На сайте» в списке не изменилась');
  await sw.click();
  await page.waitForTimeout(200);
  return fails;
}

// Переименование: Enter сохраняет, пустое имя даёт ошибку под полем, Escape отменяет.
async function rename(page) {
  const fails = [];
  await openDoc(page, 0);
  await page.locator('[data-doc-rename]').click();
  const input = page.locator('input[name="docname"]');
  await input.waitFor({ state: 'visible', timeout: 2000 });
  if (!(await page.evaluate(() => document.activeElement?.name === 'docname'))) fails.push('после «Переименовать» фокус не в поле');
  await input.fill('');
  await page.keyboard.press('Enter');
  if (!(await page.locator('[data-field-error]').count())) fails.push('пустое название: нет ошибки под полем');
  await input.fill('Сертификат, новое имя.pdf');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  if (!(await names(page)).includes('Сертификат, новое имя.pdf')) fails.push('после Enter новое название не попало в список');
  await page.locator('[data-doc-rename]').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  if (!(await page.locator(PV).count())) fails.push('Escape при переименовании закрыл весь предпросмотр');
  if (await page.locator('input[name="docname"]').count()) fails.push('Escape не отменил переименование');
  return fails;
}

// Загрузка: полоса прогресса с этапами «Шифрую… Загружаю… Готово», без спиннера, документ появляется в списке.
async function upload(page, ctx) {
  const fails = [];
  await closePv(page);
  const n0 = await page.locator('[data-doc]').count();
  await page.locator('[data-upload-drop] input[type="file"]').setInputFiles({ name: 'Договор займа.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  const seen = [];
  const vals = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 9000) {
    const st = (await page.locator('[data-upload-stage]').first().innerText({ timeout: 300 }).catch(() => '')).trim();
    if (st && seen[seen.length - 1] !== st) seen.push(st);
    const v = await page.locator('[data-upload-progress]').getAttribute('aria-valuenow', { timeout: 300 }).catch(() => null);
    if (v != null) vals.push(+v);
    if (st === 'Готово') { if (ctx.shot && !ctx.shotUp) { ctx.shotUp = true; await ctx.shot(`${ctx.name}-upload-${ctx.vp.name}`); } break; }
    await page.waitForTimeout(120);
  }
  if (seen.join('|') !== 'Шифрую…|Загружаю…|Готово') fails.push(`этапы загрузки: «${seen.join(' → ')}», нужно «Шифрую… → Загружаю… → Готово»`);
  if (vals.length < 5 || vals.some((v, i) => i && v < vals[i - 1]) || Math.max(...vals) < 100) fails.push(`полоса прогресса не растёт до 100: ${vals.slice(0, 12).join(',')}`);
  const spin = await page.evaluate(() => [...document.querySelectorAll('body *')].some((e) => /spin|rotate/i.test(getComputedStyle(e).animationName) || /spinner|loader/i.test(e.className?.baseVal ?? e.className ?? '')));
  if (spin) fails.push('на странице есть спиннер');
  await page.waitForSelector('[data-upload-progress]', { state: 'detached', timeout: 4000 }).catch(() => fails.push('после «Готово» зона загрузки не вернулась'));
  const list = await names(page);
  if (list.length !== n0 + 1 || list[0] !== 'Договор займа.pdf') fails.push(`после загрузки документов ${list.length}, ожидалось ${n0 + 1}, первый «${list[0]}»`);
  return fails;
}

// Удаление с подтверждением: «Отмена» оставляет документ, «Удалить» убирает и закрывает предпросмотр.
async function remove(page) {
  const fails = [];
  const n0 = await page.locator('[data-doc]').count();
  await openDoc(page, 1);
  await page.locator('[data-doc-delete]').click();
  const box = page.locator('[data-delete-confirm]');
  try { await box.waitFor({ state: 'visible', timeout: 2000 }); } catch { return ['«Удалить» не показал подтверждение']; }
  if (!(await page.evaluate(() => document.activeElement?.closest('[data-delete-confirm]') != null))) fails.push('при подтверждении фокус не внутри блока');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  if (await box.count()) fails.push('Escape не закрыл подтверждение');
  if (!(await page.locator(PV).count())) fails.push('Escape при подтверждении закрыл весь предпросмотр');
  if ((await page.locator('[data-doc]').count()) !== n0) fails.push('отмена удаления убрала документ');
  await page.locator('[data-doc-delete]').click();
  await page.locator('[data-delete-yes]').click();
  await page.waitForTimeout(400);
  if ((await page.locator('[data-doc]').count()) !== n0 - 1) fails.push(`после удаления документов ${await page.locator('[data-doc]').count()}, ожидалось ${n0 - 1}`);
  if (await page.locator(PV).count()) fails.push('после удаления предпросмотр остался открытым');
  return fails;
}

export async function test(page, ctx) {
  const fails = [];
  const tests = [
    (p) => shellNavTests(p, ctx, '12-documents.html'),
    content,
    ...(ctx.reduced ? [] : [(p) => shellThemeTests(p, ctx), () => skeletonMatches(ctx, '[data-doc]', 6)]),
    preview, search, views, resumeSwitch, rename, upload, remove,
  ];
  for (const t of tests) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name || 'проверка'} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
