// Проверки 06-resume: резюме как печатный документ. Разделы, PDF из кабинета, Telegram с готовым текстом, RU/EN, обе темы, меню.
import { themeTests } from './_theme.mjs';
import { menuLinks } from './_menu.mjs';

export const required = [
  'h1',
  'nav[data-menu-capsule]',
  'html[data-theme]',
  '[data-cv=about]',
  ['[data-cv=exp] [data-job]', 3],
  '[data-cv=stack] .chip',
  '[data-cv=edu] [data-edu]',
  ['[data-cv=certs] [data-cert]', 3, 3],
  '[data-stub-note]',
  ['a[data-pdf][href$=".pdf"][download]', 1, 1],
  'a[data-order][href^="https://t.me/"][href*="?text=%D0"]',
  'footer a[href*="05-privacy"]',
  'footer [data-lang-switch]',
];

const CERTS = { ru: ['Курс по React', 'TypeScript, продвинутый', 'Английский B2'], en: ['React course', 'TypeScript, advanced', 'English B2'] };
const LABELS = ['about', 'exp', 'stack', 'edu', 'certs'];

// Документ: метки разделов моноширинные и начинаются с «//», опыт и образование помечены как заглушки,
// сертификаты — названия из «Документов», PDF — версия «на сайте» (Резюме ru.pdf).
async function documentShape(page, lang) {
  const fails = [];
  const s = await page.evaluate((ids) => ({
    labels: ids.map((id) => { const h = document.querySelector(`[data-cv=${id}] > .label`); return h ? { text: h.textContent.trim(), font: getComputedStyle(h).fontFamily } : null; }),
    jobs: [...document.querySelectorAll('[data-job]')].map((j) => !!j.querySelector('[data-stub]')),
    edu: [...document.querySelectorAll('[data-edu]')].map((j) => !!j.querySelector('[data-stub]')),
    certs: [...document.querySelectorAll('[data-cert] .t')].map((c) => c.textContent.trim()),
    pdf: document.querySelector('a[data-pdf]')?.getAttribute('download'),
    chipFont: getComputedStyle(document.querySelector('.chip')).fontFamily,
  }), LABELS);
  s.labels.forEach((l, i) => {
    if (!l) fails.push(`нет метки раздела ${LABELS[i]}`);
    else {
      if (!l.text.startsWith('//')) fails.push(`метка раздела «${l.text}» без «//»`);
      if (!/JetBrains Mono/.test(l.font)) fails.push(`метка «${l.text}» не моноширинная`);
    }
  });
  if (s.jobs.some((x) => !x)) fails.push('не каждый пункт опыта помечен как заглушка');
  if (s.edu.some((x) => !x)) fails.push('образование не помечено как заглушка');
  if (s.certs.join('|') !== CERTS[lang].join('|')) fails.push(`сертификаты (${lang}): ${s.certs.join(', ')}; ждали ${CERTS[lang].join(', ')}`);
  if (s.pdf !== 'Резюме ru.pdf') fails.push(`PDF: download=${s.pdf}, ждали версию «на сайте» «Резюме ru.pdf»`);
  if (!/JetBrains Mono/.test(s.chipFont)) fails.push('чипы стека не моноширинные');
  return fails;
}

// PDF в макете (Artifacts не дают скачивать): ссылка остаётся, клик перехвачен и показывает тост, перехода нет.
async function pdfToast(page) {
  const fails = [];
  const before = page.url();
  let download = false;
  page.once('download', () => { download = true; });
  await page.locator('a[data-pdf]').click();
  const msg = await page.locator('[data-toast]').innerText({ timeout: 2000 }).catch(() => '');
  if (!msg.includes('В макете файл не скачивается')) fails.push(`клик по PDF: тост «${msg}», ждали «В макете файл не скачивается»`);
  await page.waitForTimeout(300);
  if (page.url() !== before || download) fails.push('клик по PDF ушёл по ссылке или начал скачивание');
  return fails;
}

// Telegram: кириллица и перенос строки кодируются без потерь.
async function orderText(page) {
  const fails = [];
  for (const href of await page.locator('a[data-order]').evaluateAll((as) => as.map((a) => a.href))) {
    const text = new URL(href).searchParams.get('text') || '';
    if (!/^Здравствуйте/.test(text) || !text.includes('\n')) fails.push(`текст заказа раскодирован неверно: ${JSON.stringify(text)}`);
  }
  return fails;
}

// Язык: EN меняет заголовок, разделы и ссылку Telegram без перезагрузки, PDF остаётся версией «на сайте».
async function language(page) {
  const fails = [];
  const h1 = await page.locator('h1').innerText();
  await page.evaluate(() => { window.__noReload = true; });
  await page.locator('footer [data-lang-switch] button', { hasText: 'EN' }).first().click();
  await page.waitForTimeout(400);
  if ((await page.locator('h1').innerText()) === h1) fails.push('после EN заголовок h1 не изменился');
  if ((await page.evaluate(() => document.documentElement.lang)) !== 'en') fails.push('после EN html[lang] не en');
  if (!(await page.evaluate(() => window.__noReload === true))) fails.push('переключение языка перезагрузило страницу');
  const href = await page.locator('a[data-order]').first().getAttribute('href');
  if (!href?.includes('?text=Hi')) fails.push(`после EN ссылка Telegram не на английском: ${href}`);
  if (!/pdf/i.test(await page.locator('a[data-pdf]').innerText())) fails.push('после EN кнопка PDF без слова PDF');
  fails.push(...(await documentShape(page, 'en')));
  return fails;
}

const shape = (page) => documentShape(page, 'ru');
const menu = (page, ctx) => menuLinks(page, ctx, 2);

export async function test(page, ctx) {
  const fails = [];
  const list = ctx.reduced ? [shape] : [shape, pdfToast, orderText, menu, themeTests, language];
  for (const t of list) {
    try { fails.push(...(await t(page, ctx))); }
    catch (e) { fails.push(`${t.name || 'проверка'} упала: ${e.message.split('\n')[0]}`); }
  }
  return fails;
}
