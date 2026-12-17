// Проверки 05-privacy: типографичная страница политики, пометка черновика, оглавление, обе темы.
import { menuLinks } from './_menu.mjs';
import { themeTests } from './_theme.mjs';

export const required = [
  'h1',
  'nav[data-menu-capsule]',
  'a[href*="01-home"]',
  '[data-draft]',
  ['article section[id]', 10],
  'footer [data-lang-switch]',
  'html[data-theme]',
];

// Пометка: черновик, финальный текст готовит legal.
async function draft(page) {
  const t = (await page.locator('[data-draft]').innerText()).toLowerCase();
  const fails = [];
  if (!t.includes('черновик')) fails.push(`[data-draft] без слова «черновик»: «${t}»`);
  if (!t.includes('legal')) fails.push(`[data-draft] не говорит, что текст готовит legal: «${t}»`);
  return fails;
}

// Оглавление ведёт к разделу, раздел встаёт ниже капсулы меню.
async function toc(page, ctx) {
  const link = page.locator(ctx.vp.name === '1440' ? '[data-toc] a[href="#p-7"]' : '[data-toc-mobile] a[href="#p-7"]');
  if (ctx.vp.name !== '1440') await page.locator('[data-toc-mobile] summary').click();
  await link.click();
  await page.waitForTimeout(1200);
  const top = await page.evaluate(() => document.getElementById('p-7').getBoundingClientRect().top);
  const fails = [];
  if (top < 60 || top > 260) fails.push(`после перехода по оглавлению раздел 7 стоит на ${Math.round(top)} px от верха`);
  if (ctx.vp.name === '1440') {
    const cur = await page.locator('[data-toc] a[aria-current="true"]').getAttribute('href').catch(() => null);
    if (cur !== '#p-7') fails.push(`в оглавлении текущим отмечен ${cur}, ждали #p-7`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  return fails;
}

async function language(page) {
  const fails = [];
  const h1 = await page.locator('h1').innerText();
  await page.evaluate(() => { window.__noReload = true; });
  await page.locator('footer [data-lang-switch] button', { hasText: 'EN' }).first().click();
  await page.waitForTimeout(400);
  if ((await page.locator('h1').innerText()) === h1) fails.push('после EN заголовок h1 не изменился');
  if (!/draft/i.test(await page.locator('[data-draft]').innerText())) fails.push('после EN пометка черновика не на английском');
  if ((await page.evaluate(() => document.documentElement.lang)) !== 'en') fails.push('после EN html[lang] не en');
  if (!(await page.evaluate(() => window.__noReload === true))) fails.push('переключение языка перезагрузило страницу');
  return fails;
}

// Капсула в стиле главной и пункты меню [Главная] [Портфолио] [Резюме].
const menu = (page, ctx) => menuLinks(page, ctx, -1);

export async function test(page, ctx) {
  const fails = [];
  const list = ctx.reduced ? [draft] : [draft, toc, menu, themeTests, language];
  for (const t of list) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
