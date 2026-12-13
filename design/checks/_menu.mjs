// Общая проверка раскрытого меню публичных страниц (01, 02, 05, 06):
// пункты [Главная] [Портфолио] [Резюме] в этом порядке, текущий отмечен aria-current, рядом RU/EN и тема.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const shotDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');
const MENU_BTN = 'nav[data-menu-capsule] button[aria-controls]';
const WANT = [/01-home\.html|^#top$/, /02-portfolio\.html/, /06-resume\.html/];

export async function menuLinks(page, ctx, current) {
  const fails = [];
  // Капсула в стиле 04b: [Заказать] и [Меню] в квадратных скобках, моноширинный шрифт.
  const cap = await page.evaluate(() => {
    const nav = document.querySelector('nav[data-menu-capsule]');
    const order = nav?.querySelector('a[data-order]');
    const btn = nav?.querySelector('button[aria-controls]');
    return { order: order?.textContent.trim(), btn: btn?.textContent.trim(), font: btn ? getComputedStyle(btn).fontFamily : '' };
  });
  if (!/^\[.+\]$/.test(cap.order || '')) fails.push(`капсула: «Заказать» не в скобках: «${cap.order}»`);
  if (!/^\[.+\]$/.test(cap.btn || '')) fails.push(`капсула: «Меню» не в скобках: «${cap.btn}»`);
  if (!/JetBrains Mono/.test(cap.font)) fails.push(`капсула: шрифт кнопки меню не моноширинный (${cap.font})`);

  await page.locator(MENU_BTN).click();
  await page.waitForSelector('[role=dialog] .sheet-nav a', { state: 'visible', timeout: 3000 });
  await page.waitForTimeout(650);
  const items = await page.$$eval('[role=dialog] .sheet-nav a', (as) => as.map((a) => ({
    href: a.getAttribute('href'), text: a.querySelector('.t')?.textContent.trim() ?? '', cur: a.getAttribute('aria-current'),
  })));
  if (items.length !== 3) fails.push(`в меню ${items.length} пунктов, нужно 3 (Главная, Портфолио, Резюме)`);
  WANT.forEach((re, i) => {
    if (!items[i] || !re.test(items[i].href)) fails.push(`пункт меню ${i + 1}: href ${items[i]?.href}, ждали ${re}`);
    else if (!/^\[.+\]$/.test(items[i].text)) fails.push(`пункт меню ${i + 1} не в скобках: «${items[i].text}»`);
  });
  const cur = items.findIndex((x) => x.cur === 'page');
  if (cur !== current) fails.push(`в меню текущим отмечен пункт ${cur + 1}, ждали ${current + 1}`);
  const prefs = await page.evaluate(() => !!document.querySelector('[role=dialog] [data-lang-switch]') && !!document.querySelector('[role=dialog] [data-theme-switch]'));
  if (!prefs) fails.push('в раскрытом меню нет RU/EN или переключателя темы');
  if (ctx.shot) await page.screenshot({ path: join(shotDir, `${ctx.name}-menu-${ctx.vp.name}.png`) });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role=dialog]', { state: 'detached', timeout: 3000 }).catch(() => fails.push('Escape не закрыл меню'));
  await page.waitForTimeout(700);
  return fails;
}
