// Проверки 03-options (архив выбора акцента и объекта). Темы на этой странице нет.
// Строка или [селектор, минимум, максимум]: проверяется число совпадений.
export const required = [
  ['[data-accent-option]', 4],
  ['[data-object-option]', 3, 3],
  'canvas',
  '[data-stage][data-gl="ok"]',
  '[data-options-panel]',
];

const cssAccent = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase());

const tests = [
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

export async function test(page, ctx) {
  if (ctx.reduced) return [];
  const fails = [];
  for (const t of tests) fails.push(...(await t(page, ctx)));
  return fails;
}
