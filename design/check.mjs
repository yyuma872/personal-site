#!/usr/bin/env node
// Проверка макетов: node design/check.mjs [имя]
// Без аргумента проверяет все design/mockups/[0-9]*.html.
// Для каждого макета: file://, ожидание body[data-ready], ошибки консоли и pageerror,
// scrollWidth <= innerWidth, обязательные селекторы, повтор с reducedMotion: 'reduce',
// скриншоты 1440 и 390 в design/screenshots/. Код выхода 0 только если всё прошло.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REQUIRED = {
  '00-style': ['[data-skeleton-demo]', '[data-menu-capsule]', '[data-palette]'],
  '01-home': [
    '[data-menu-capsule]',
    '[data-section=hero]',
    '[data-section=about]',
    '[data-section=portfolio-teaser] a[href*="02-portfolio"]',
    'a[data-order][href^="https://t.me/"][href*="?text=%D0"]',
    'footer a[href*="05-privacy"]',
    '[data-lang-switch]',
  ],
  // Строка или [селектор, минимум, максимум]: проверяется число совпадений.
  '03-options': [
    ['[data-accent-option]', 4],
    ['[data-object-option]', 3, 3],
    'canvas',
    '[data-stage][data-gl="ok"]',
    '[data-options-panel]',
  ],
};

// Дополнительные проверки страницы. Запускаются после скриншота, только в обычном режиме.
// Каждая возвращает список провалов.
const EXTRA = {
  '01-home': [
    // Текст заказа: кириллица и перенос строки кодируются и раскодируются без потерь.
    async (page) => {
      const fails = [];
      const hrefs = await page.locator('a[data-order]').evaluateAll((as) => as.map((a) => a.href));
      if (!hrefs.length) return ['нет ни одной a[data-order]'];
      for (const href of hrefs) {
        const text = new URL(href).searchParams.get('text') || '';
        if (!/^Здравствуйте/.test(text) || !text.includes('\n')) fails.push(`текст заказа раскодирован неверно: ${JSON.stringify(text)} (${href})`);
      }
      return fails;
    },
    // Клавиатура (только 1440): Enter по кнопке капсулы даёт [data-menu-open], Escape снимает и возвращает фокус.
    async (page, vp) => {
      if (vp.name !== '1440') return [];
      const fails = [];
      const btn = page.locator('[data-menu-capsule] button[aria-controls]');
      if ((await btn.count()) !== 1) return ['в капсуле нет кнопки меню с aria-controls'];
      await btn.focus();
      await page.keyboard.press('Enter');
      try { await page.waitForSelector('[data-menu-open]', { state: 'attached', timeout: 2000 }); }
      catch { fails.push('Enter по кнопке капсулы не дал [data-menu-open]'); return fails; }
      const inside = await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));
      if (!inside) fails.push('после открытия фокус не внутри меню');
      await page.keyboard.press('Escape');
      try { await page.waitForSelector('[data-menu-open]', { state: 'detached', timeout: 2000 }); }
      catch { fails.push('Escape не снял [data-menu-open]'); return fails; }
      await page.waitForTimeout(700); // морфинг обратно в капсулу
      const back = await page.evaluate(() => document.activeElement?.matches('[data-menu-capsule] button[aria-controls]') ?? false);
      if (!back) fails.push('после Escape фокус не вернулся на кнопку меню');
      return fails;
    },
    // Язык: переключатель меняет тексты и ссылку заказа без перезагрузки.
    async (page) => {
      const fails = [];
      const before = await page.locator('h1').innerText();
      await page.evaluate(() => { window.__noReload = true; });
      await page.locator('[data-lang-switch] button', { hasText: 'EN' }).first().click();
      await page.waitForTimeout(400);
      const after = await page.locator('h1').innerText();
      const lang = await page.evaluate(() => document.documentElement.lang);
      const kept = await page.evaluate(() => window.__noReload === true);
      const href = await page.locator('a[data-order]').first().getAttribute('href');
      if (after === before) fails.push('после EN заголовок h1 не изменился');
      if (lang !== 'en') fails.push(`после EN html[lang] = ${lang}`);
      if (!kept) fails.push('переключение языка перезагрузило страницу');
      if (!href?.includes('?text=Hi')) fails.push(`после EN ссылка заказа не на английском: ${href}`);
      return fails;
    },
  ],
};

const cssAccent = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase());

EXTRA['03-options'] = [
  // Клик по варианту акцента меняет --accent на :root на цвет этого варианта.
  async (page) => {
    const fails = [];
    const opts = page.locator('[data-accent-option]');
    const n = await opts.count();
    const seen = new Set();
    for (let i = n - 1; i >= 0; i--) {
      const want = ((await opts.nth(i).getAttribute('data-accent')) || '').toUpperCase();
      await opts.nth(i).click();
      const got = await cssAccent(page);
      if (!want || got !== want) fails.push(`вариант акцента ${i + 1}: --accent = ${got}, ожидался ${want}`);
      seen.add(got);
    }
    if (seen.size !== n) fails.push(`варианты акцента дают ${seen.size} разных --accent из ${n}`);
    return fails;
  },
  // Клик по варианту объекта меняет объект на сцене, сцена снова рисует кадр.
  async (page) => {
    const fails = [];
    const opts = page.locator('[data-object-option]');
    for (let i = 0; i < (await opts.count()); i++) {
      const want = await opts.nth(i).getAttribute('data-object');
      await opts.nth(i).click();
      try {
        await page.waitForSelector(`[data-stage][data-object="${want}"][data-gl="ok"]`, { state: 'attached', timeout: 5000 });
      } catch { fails.push(`после клика по объекту ${want} сцена не показала его`); }
    }
    return fails;
  },
  // Клавиатура: стрелка в группе акцента меняет --accent, в группе объектов меняет объект.
  async (page) => {
    const fails = [];
    await page.locator('[data-accent-option] input').first().focus();
    await page.locator('[data-accent-option] input').first().press('Space');
    const a0 = await cssAccent(page);
    await page.keyboard.press('ArrowRight');
    const a1 = await cssAccent(page);
    if (a0 === a1) fails.push('стрелка вправо в группе акцента не сменила --accent');
    const focused = await page.evaluate(() => document.activeElement?.closest('[data-accent-option]') != null);
    if (!focused) fails.push('после стрелки фокус ушёл из группы акцента');
    const obj = page.locator('[data-object-option] input').first();
    await obj.focus();
    await obj.press('Space');
    const o0 = await obj.getAttribute('value');
    await page.waitForSelector(`[data-stage][data-object="${o0}"][data-gl="ok"]`, { state: 'attached', timeout: 3000 }).catch(() => {});
    await page.keyboard.press('ArrowRight');
    const changed = await page.waitForFunction((o) => {
      const s = document.querySelector('[data-stage]');
      return s.dataset.object !== o && s.dataset.gl === 'ok';
    }, o0, { timeout: 3000 }).then(() => true, () => false);
    if (!changed) fails.push('стрелка вправо в группе объектов не сменила объект на сцене');
    return fails;
  },
  // Панель видна целиком в окне.
  async (page) => {
    const r = await page.locator('[data-options-panel]').boundingBox();
    const vp = page.viewportSize();
    if (!r) return ['панель вариантов не видна'];
    if (r.x < 0 || r.y < 0 || r.x + r.width > vp.width + 0.5 || r.y + r.height > vp.height + 0.5) return [`панель выходит за окно: ${JSON.stringify(r)}`];
    return [];
  },
];

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
];
const READY_TIMEOUT = 20000;

function loadPlaywright() {
  const tries = [
    () => createRequire(import.meta.url)('playwright'),
    () => createRequire('/usr/lib/node_modules/')('playwright'),
    () => {
      const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
      return createRequire(join(root, '/'))('playwright');
    },
  ];
  for (const t of tries) {
    try { return t(); } catch { /* следующий вариант */ }
  }
  throw new Error('playwright не найден (ни локально, ни глобально)');
}

const here = dirname(fileURLToPath(import.meta.url));
const mockDir = join(here, 'mockups');
const shotDir = join(here, 'screenshots');

const arg = process.argv[2];
let names;
if (arg) {
  names = [arg.replace(/\.html$/, '')];
} else {
  names = existsSync(mockDir)
    ? readdirSync(mockDir).filter((f) => /^[0-9].*\.html$/.test(f)).map((f) => f.replace(/\.html$/, '')).sort()
    : [];
  if (!names.length) {
    console.log('FAIL: в design/mockups нет файлов [0-9]*.html');
    process.exit(1);
  }
}

async function runOnce(browser, name, vp, reduced) {
  const file = resolve(mockDir, `${name}.html`);
  const errors = [];
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} (${r.failure()?.errorText})`));

  const fails = [];
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  try {
    await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: READY_TIMEOUT });
  } catch {
    const fatal = await page.locator('#fatal').innerText().catch(() => '');
    fails.push(`нет body[data-ready] за ${READY_TIMEOUT} мс${fatal ? `; #fatal: «${fatal.trim()}»` : ''}`);
  }
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForTimeout(1200); // даём закончиться появлению контента и внутренним скелетонам

  const fatal = (await page.locator('#fatal').innerText().catch(() => '')).trim();
  if (fatal && !fails.some((f) => f.includes('#fatal'))) fails.push(`#fatal: «${fatal}»`);

  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  if (sw > iw) fails.push(`горизонтальный скролл: scrollWidth ${sw} > innerWidth ${iw}`);

  for (const req of REQUIRED[name] || []) {
    const [sel, min = 1, max = Infinity] = Array.isArray(req) ? req : [req];
    const n = await page.locator(sel).count();
    if (n === 0) fails.push(`нет обязательного селектора ${sel}`);
    else if (n < min || n > max) fails.push(`${sel}: найдено ${n}, нужно ${max === Infinity ? `не меньше ${min}` : min === max ? min : `${min}–${max}`}`);
  }

  if (!reduced) {
    mkdirSync(shotDir, { recursive: true });
    await page.screenshot({ path: join(shotDir, `${name}-${vp.name}.png`), fullPage: true });
    for (const check of EXTRA[name] || []) {
      try { fails.push(...(await check(page, vp))); }
      catch (e) { fails.push(`доп. проверка упала: ${e.message}`); }
    }
  }

  fails.push(...errors);
  await context.close();
  return fails;
}

const { chromium } = loadPlaywright();
let ok = true;
let browser;
try {
  for (const name of names) {
    const file = join(mockDir, `${name}.html`);
    if (!existsSync(file)) {
      console.log(`FAIL ${name}: file not found (${file})`);
      ok = false;
      continue;
    }
    browser ??= await chromium.launch();
    for (const reduced of [false, true]) {
      for (const vp of VIEWPORTS) {
        const label = `${name} @${vp.name}${reduced ? ' reduced-motion' : ''}`;
        const fails = await runOnce(browser, name, vp, reduced);
        if (fails.length) {
          ok = false;
          console.log(`FAIL ${label}`);
          for (const f of fails) console.log(`  - ${f}`);
        } else {
          console.log(`PASS ${label}`);
        }
      }
    }
    if (existsSync(join(shotDir, `${name}-1440.png`))) {
      console.log(`  скриншоты: design/screenshots/${name}-1440.png, design/screenshots/${name}-390.png`);
    }
  }
} finally {
  await browser?.close();
}
console.log(ok ? 'RESULT: PASS' : 'RESULT: FAIL');
process.exit(ok ? 0 : 1);
