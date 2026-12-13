// Проверки 10-login: личный вход в кабинет (пароль, код TOTP, ключ доступа, ошибка кода).
import { shellThemeTests } from './_shell.mjs';

export const required = [
  '[data-step=password]',
  '[data-step=password] input[type=password][autocomplete="current-password"]',
  '[data-passkey]',
  '[data-theme-switch]',
  'html[data-theme]',
];

const step = (page) => page.evaluate(() => document.querySelector('[data-step]')?.dataset.step);

// Ни регистрации, ни логотипов «нам доверяют»: это личный вход.
async function privateOnly(page) {
  const text = (await page.locator('body').innerText()).toLowerCase();
  const fails = [];
  for (const w of ['регистрац', 'зарегистр', 'создать аккаунт', 'нам доверяют']) if (text.includes(w)) fails.push(`на странице входа есть «${w}»`);
  return fails;
}

// Пустой пароль: ошибка под полем, шаг не меняется.
async function emptyPassword(page) {
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.waitForTimeout(250);
  const fails = [];
  if ((await step(page)) !== 'password') fails.push('пустой пароль перевёл на следующий шаг');
  const err = await page.locator('[data-step=password] [data-field-error]').innerText().catch(() => '');
  if (!err.trim()) fails.push('пустой пароль: нет текста ошибки [data-field-error] под полем');
  return fails;
}

// Пароль → «Войти» → шаг кода с 6 полями; неверный код даёт «Неверный код».
async function totpFlow(page, ctx) {
  const fails = [];
  await page.locator('[data-step=password] input[type=password]').fill('пароль-для-макета');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  try { await page.waitForSelector('[data-step=totp]', { state: 'visible', timeout: 3000 }); }
  catch { return ['«Войти» не перевёл на [data-step=totp]']; }
  const inputs = page.locator('[data-step=totp] input[data-code-digit]');
  if ((await inputs.count()) !== 6) fails.push(`в шаге кода ${await inputs.count()} полей, нужно 6`);
  await page.waitForTimeout(350);
  const focused = await page.evaluate(() => document.activeElement?.matches('[data-code-digit]') ?? false);
  if (!focused) fails.push('после перехода к коду фокус не в первом поле');
  if (ctx.shot) await ctx.shot(`${ctx.name}-totp-${ctx.vp.name}`);
  await page.keyboard.type('000000');
  try { await page.waitForSelector('[data-code-error]', { state: 'visible', timeout: 3000 }); }
  catch { return [...fails, 'неверный код не показал [data-code-error]']; }
  const msg = await page.locator('[data-code-error]').innerText();
  if (!/Неверный код/.test(msg)) fails.push(`текст ошибки кода: «${msg}»`);
  const role = await page.locator('[data-code-error]').getAttribute('role');
  if (role !== 'alert') fails.push('ошибка кода без role="alert"');
  await page.waitForTimeout(500);
  if (ctx.shot) await ctx.shot(`${ctx.name}-error-${ctx.vp.name}`);
  // Вставка кода целиком раскладывает цифры по полям.
  await page.locator('[data-code-digit]').first().focus();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '12 34 5');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(150);
  const vals = await inputs.evaluateAll((els) => els.map((e) => e.value).join(''));
  if (vals !== '12345') fails.push(`вставка «12 34 5» дала в полях «${vals}»`);
  return fails;
}

// Ключ доступа: кнопка ведёт на шаг подтверждения, «Отменить» возвращает к паролю.
async function passkeyFlow(page, ctx) {
  const fails = [];
  await page.goto(ctx.url, { waitUntil: 'load' });
  await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(500);
  await page.locator('[data-passkey]').click();
  try { await page.waitForSelector('[data-step=passkey]', { state: 'visible', timeout: 3000 }); }
  catch { return ['кнопка [data-passkey] не показала [data-step=passkey]']; }
  await page.waitForTimeout(400);
  if (ctx.shot) await ctx.shot(`${ctx.name}-passkey-${ctx.vp.name}`);
  await page.getByRole('button', { name: 'Отменить' }).click();
  try { await page.waitForSelector('[data-step=password]', { state: 'visible', timeout: 3000 }); }
  catch { fails.push('«Отменить» в шаге ключа доступа не вернул к паролю'); }
  return fails;
}

const loginUi = { open: async () => {}, close: async () => {} };

export async function test(page, ctx) {
  const fails = [];
  const tests = ctx.reduced ? [privateOnly, emptyPassword, totpFlow, passkeyFlow]
    : [privateOnly, (p) => shellThemeTests(p, ctx, loginUi), emptyPassword, totpFlow, passkeyFlow];
  for (const t of tests) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name || 'тема'} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
