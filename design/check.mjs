#!/usr/bin/env node
// Проверка макетов: node design/check.mjs [имя]
// Без аргумента проверяет все design/mockups/[0-9]*.html.
// Для каждого макета: http://127.0.0.1 (свой статический сервер, см. ниже), ожидание body[data-ready], ошибки консоли и pageerror,
// scrollWidth <= innerWidth, обязательные селекторы, повтор с reducedMotion: 'reduce',
// скриншоты 1440 и 390 в design/screenshots/. Код выхода 0 только если всё прошло.
// Селекторы и тесты страницы лежат в design/checks/<имя>.mjs:
//   export const required = ['sel', ['sel', min, max]];
//   export async function test(page, ctx) { return [/* провалы */]; }
// ctx: { name, url, vp, reduced, shot(имя), open(опции контекста) → { page, errors, close() } }.
// Основные прогоны идут с colorScheme: 'dark' (тема «Система» → тёмная); светлую тему проверяет checks/_theme.mjs.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

// Страницы отдаются по http с 127.0.0.1, а не через file://. Причина (задача 8): на file:// Chromium иногда
// привязывает перезагруженный документ к пустому localStorage — данные в контексте есть (новая вкладка их видит),
// а после page.goto на тот же адрес localStorage.length = 0. Так «плавал» тест сохранения темы (около 1 из 15
// перезагрузок). По http с настоящим origin 0 из 60.
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf' };
function serve(dir) {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    if (path === 'favicon.ico') { res.writeHead(204).end(); return; }
    const file = join(dir, path);
    if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}
const server = await serve(mockDir);
const base = `http://127.0.0.1:${server.address().port}/`;

async function openPage(browser, vp, reduced, extra = {}) {
  const errors = [];
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    colorScheme: 'dark',
    ...extra,
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} (${r.failure()?.errorText})`));
  return { page, errors, close: () => context.close() };
}

async function runOnce(browser, name, vp, reduced, spec) {
  const url = `${base}${name}.html`;
  const { page, errors, close } = await openPage(browser, vp, reduced);

  const fails = [];
  await page.goto(url, { waitUntil: 'load' });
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

  for (const req of spec.required || []) {
    const [sel, min = 1, max = Infinity] = Array.isArray(req) ? req : [req];
    const n = await page.locator(sel).count();
    if (n === 0) fails.push(`нет обязательного селектора ${sel}`);
    else if (n < min || n > max) fails.push(`${sel}: найдено ${n}, нужно ${max === Infinity ? `не меньше ${min}` : min === max ? min : `${min}–${max}`}`);
  }

  const shot = (file) => page.screenshot({ path: join(shotDir, `${file}.png`), fullPage: true });
  mkdirSync(shotDir, { recursive: true });
  if (!reduced) await shot(`${name}-${vp.name}`);
  if (spec.test) {
    const ctx = { name, url, vp, reduced, shot: reduced ? null : shot, open: (extra) => openPage(browser, vp, reduced, extra) };
    try { fails.push(...(await spec.test(page, ctx))); }
    catch (e) { fails.push(`проверка страницы упала: ${e.message.split('\n')[0]}`); }
  }

  fails.push(...errors);
  await close();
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
    const specFile = join(here, 'checks', `${name}.mjs`);
    if (!existsSync(specFile)) {
      console.log(`FAIL ${name}: нет design/checks/${name}.mjs с required и test`);
      ok = false;
      continue;
    }
    const spec = await import(pathToFileURL(specFile).href);
    browser ??= await chromium.launch();
    for (const reduced of [false, true]) {
      for (const vp of VIEWPORTS) {
        const label = `${name} @${vp.name}${reduced ? ' reduced-motion' : ''}`;
        const fails = await runOnce(browser, name, vp, reduced, spec);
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
  server.close();
}
console.log(ok ? 'RESULT: PASS' : 'RESULT: FAIL');
process.exit(ok ? 0 : 1);
