import { expect, test, type Page } from '@playwright/test'

// Меню публичных страниц: на компьютере вертикальная капсула слева, на телефоне капсула снизу.

const PAGES = ['', '/portfolio', '/resume', '/privacy'] as const
const onlyDesktop = (name: string) => test.skip(name !== 'desktop-1440', 'только десктоп')
const onlyPhone = (name: string) => test.skip(name !== 'mobile-390', 'только телефон')

const hrefs = (page: Page, selector: string) => page.locator(selector).evaluateAll((as) => as.map((a) => a.getAttribute('href')))
const LINKS = ['/ru', '/ru/portfolio', '/ru/resume', '/ru#ask', '/dashboard']
const NAMES = ['Главная', 'Портфолио', 'Резюме', 'Заявка', 'Кабинет']

test('1440: капсула слева с пунктами, кабинетом и языком, переключателя темы нет', async ({ page }, info) => {
  onlyDesktop(info.project.name)
  await page.goto('/ru')
  const rail = page.getByRole('navigation', { name: 'Главное меню' })
  await expect(rail.locator('a:not(.logo)')).toHaveText(NAMES)
  expect(await hrefs(page, '#rail a:not(.logo)')).toEqual(LINKS)
  await expect(rail.getByRole('link', { name: 'Главная', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(rail.locator('[data-lang-switch] button')).toHaveText(['RU', 'EN'])
  await expect(page.locator('[data-theme-switch]')).toHaveCount(0)
  const box = (await rail.boundingBox())!
  expect(box.x).toBe(16)
  expect(box.width).toBe(104)
  await expect(page.locator('#dock')).toBeHidden()
})

test('«Кабинет» без входа ведёт на страницу логина', async ({ browser, baseURL }, info) => {
  // чистый контекст: в проектах тестов владелец уже вошёл
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] }, viewport: info.project.use.viewport })
  const page = await context.newPage()
  await page.goto('/ru')
  const phone = info.project.name === 'mobile-390'
  if (phone) await page.locator('#burger').click()
  await page.locator(phone ? '#sheet .cab' : '#rail .cab').click()
  await expect(page).toHaveURL(/\/dashboard\/login/)
  await context.close()
})

test('1440: меню на всех публичных страницах и не перекрывает содержимое', async ({ page }, info) => {
  onlyDesktop(info.project.name)
  for (const path of PAGES.slice(1)) {
    await page.goto(`/ru${path}`)
    const rail = (await page.locator('#rail').boundingBox())!
    for (const selector of ['main h1', 'footer .wrap']) {
      const box = (await page.locator(selector).first().boundingBox())!
      expect(box.x, `${path} ${selector}`).toBeGreaterThanOrEqual(rail.x + rail.width)
    }
  }
  await expect(page.locator('#rail a[aria-current]')).toHaveCount(0)
  await page.goto('/ru/resume')
  await expect(page.locator('#rail a[aria-current="page"]')).toHaveText('Резюме')
})

test('1440: на главной подсвечен пункт раздела, «Заявка» прокручивает к форме, «Главная» — наверх', async ({ page }, info) => {
  onlyDesktop(info.project.name)
  await page.goto('/ru')
  await expect(page.locator('.lp')).toHaveAttribute('data-live', 'on', { timeout: 15_000 })
  const rail = page.locator('#rail')
  await rail.getByRole('link', { name: 'Заявка' }).click()
  await expect.poll(() => page.locator('#ask').evaluate((el) => Math.abs(el.getBoundingClientRect().top)), { timeout: 15_000 }).toBeLessThan(3)
  await expect(rail.locator('a[aria-current]')).toHaveText('Заявка')
  await rail.getByRole('link', { name: 'Главная', exact: true }).click()
  await expect.poll(() => page.evaluate(() => scrollY), { timeout: 15_000 }).toBe(0)
  await expect(rail.locator('a[aria-current]')).toHaveText('Главная')
})

test('390: капсула открывается вверх, Escape закрывает и возвращает фокус', async ({ page }, info) => {
  onlyPhone(info.project.name)
  await page.goto('/ru')
  const burger = page.locator('#burger')
  const sheet = page.locator('#sheet')
  await expect(burger).toHaveText('Меню')
  await expect(sheet).toHaveAttribute('inert', '')
  await expect(page.locator('#rail')).toBeHidden()

  await burger.focus()
  await page.keyboard.press('Enter')
  await expect(burger).toHaveAttribute('aria-expanded', 'true')
  await expect(burger).toHaveText('Закрыть')
  await expect(sheet).not.toHaveAttribute('inert', '')
  await expect(sheet.locator('.links a')).toHaveText(NAMES)
  expect(await hrefs(page, '#sheet .links a')).toEqual(LINKS)
  await expect(sheet.locator('[data-lang-switch] button')).toHaveText(['RU', 'EN'])

  await page.keyboard.press('Escape')
  await expect(burger).toHaveAttribute('aria-expanded', 'false')
  await expect(burger).toBeFocused()
})

test('390: нажатие мимо и переход по пункту закрывают меню', async ({ page }, info) => {
  onlyPhone(info.project.name)
  await page.goto('/ru')
  await page.locator('#burger').click()
  await page.mouse.click(195, 60)
  await expect(page.locator('#burger')).toHaveAttribute('aria-expanded', 'false')
  await page.locator('#burger').click()
  await page.locator('#sheet').getByRole('link', { name: 'Портфолио' }).click()
  await expect(page).toHaveURL(/\/ru\/portfolio$/)
  await expect(page.locator('#burger')).toHaveAttribute('aria-expanded', 'false')
})

test('390: кнопка заявки уступает названию раздела вверху и у формы', async ({ page }, info) => {
  onlyPhone(info.project.name)
  await page.goto('/ru')
  await expect(page.locator('.lp')).toHaveAttribute('data-live', 'on', { timeout: 15_000 })
  const cta = page.locator('#dock .mid a')
  const where = page.locator('#dock .mid span')
  await expect(cta).toBeHidden()
  await expect(where).toHaveText('Главная')
  await page.evaluate(() => scrollTo({ top: innerHeight, behavior: 'instant' }))
  await expect(cta).toBeVisible()
  await cta.click()
  await expect.poll(() => page.locator('#ask').evaluate((el) => Math.abs(el.getBoundingClientRect().top)), { timeout: 15_000 }).toBeLessThan(3)
  await expect(cta).toBeHidden()
  await expect(where).toHaveText('Заявка')
})

test('390: на старых страницах меню есть, низ футера не под капсулой', async ({ page }, info) => {
  onlyPhone(info.project.name)
  for (const path of PAGES.slice(1)) {
    await page.goto(`/ru${path}`)
    await expect(page.locator('#burger')).toBeVisible()
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
    const lang = (await page.locator('footer [data-lang-switch]').boundingBox())!
    expect(lang.y + lang.height, path).toBeLessThanOrEqual(page.viewportSize()!.height - 72)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true)
  }
})

test('RU/EN меняет язык и сохраняет путь, cookie локали нет', async ({ page, context }) => {
  await page.goto('/ru/resume')
  await page.locator('footer [data-lang-switch] button', { hasText: 'EN' }).click()
  await expect(page).toHaveURL(/\/en\/resume$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('#rail a[href="/en/portfolio"]')).toHaveText('Portfolio')
  await expect(page.locator('footer [data-lang-switch] button', { hasText: 'EN' })).toHaveAttribute('aria-pressed', 'true')
  expect((await context.cookies()).map((c) => c.name)).not.toContain('NEXT_LOCALE')
})

test('ссылка заказа ведёт в Telegram с текстом на языке страницы', async ({ page }) => {
  await page.goto('/ru/resume')
  expect(await page.locator('main a[data-order]').getAttribute('href')).toMatch(/^https:\/\/t\.me\/[\w]+\?text=%D0/)
  await page.goto('/en/resume')
  expect(await page.locator('main a[data-order]').getAttribute('href')).toMatch(/^https:\/\/t\.me\/[\w]+\?text=Hi!/)
})

test('футер старых страниц: копирайт, ссылка на политику, RU/EN', async ({ page }) => {
  await page.goto('/ru/portfolio')
  const footer = page.locator('footer.site-footer')
  await expect(footer).toContainText('© 2026')
  await expect(footer.getByRole('link', { name: 'Политика конфиденциальности' })).toHaveAttribute('href', '/ru/privacy')
  await expect(footer.locator('[data-lang-switch]')).toBeVisible()
})

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('меню на телефоне открывается и закрывается', async ({ page }, info) => {
    onlyPhone(info.project.name)
    await page.goto('/ru')
    await page.locator('#burger').click()
    await expect(page.locator('#sheet').getByRole('link', { name: 'Резюме' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#burger')).toHaveAttribute('aria-expanded', 'false')
  })
})

test.describe('ссылка «Перейти к содержанию»', () => {
  for (const width of [1440, 390]) {
    test(`${width}: без фокуса невидима, после Tab показана вверху слева`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/ru')
      const skip = page.locator('a.skip')
      const hidden = await skip.boundingBox()
      // Нулевой видимый размер (visually hidden), а не только сдвиг за экран: сдвиг на телефоне терялся.
      expect(hidden === null || (hidden.width <= 1 && hidden.height <= 1)).toBe(true)
      await page.keyboard.press('Tab')
      await expect(skip).toBeFocused()
      const box = (await skip.boundingBox())!
      expect(box.width).toBeGreaterThan(80)
      expect(box.height).toBeGreaterThanOrEqual(40)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x).toBeLessThan(40)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeLessThan(40)
    })
  }
})
