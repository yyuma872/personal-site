import { expect, test } from '@playwright/test'

// Консоль чистая. Префетч ссылки на /portfolio до задачи 6 даёт 404: его пропускаем, остальные ответы >= 400 считаются ошибкой.
function watchConsole(page: import('@playwright/test').Page) {
  const problems: string[] = []
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !m.text().startsWith('Failed to load resource')) problems.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && !new URL(r.url()).pathname.endsWith('/portfolio')) problems.push(`${r.status()} ${r.url()}`)
  })
  page.on('pageerror', (e) => problems.push(e.message))
  return problems
}

for (const [locale, h1, draft] of [
  ['ru', /Разработчик/, 'Черновик'],
  ['en', /developer/i, 'Draft'],
] as const) {
  test.describe(`резюме и политика, ${locale}`, () => {
    test('резюме: ссылка PDF настоящая, Telegram с ?text=', async ({ page }) => {
      const problems = watchConsole(page)
      const res = await page.goto(`/${locale}/resume`)
      expect(res?.status()).toBe(200)
      await expect(page.locator('h1')).toHaveText(h1)
      const pdf = page.locator('a[data-pdf]')
      await expect(pdf).toHaveAttribute('href', '/files/resume-ru.pdf')
      await expect(page.locator('[data-pdf-lang]')).toContainText('PDF · RU')
      const order = page.locator('main a[data-order]')
      await expect(order).toHaveAttribute('href', /^https:\/\/t\.me\/[^?]+\?text=/)
      if (locale === 'ru') await expect(order).toHaveAttribute('href', /\?text=%D0/)
      // Стек: ровно 12 чипов.
      await expect(page.locator('[data-stack] .chip')).toHaveCount(12)
      expect(problems).toEqual([])
    })

    test('политика: h1 и пометка черновика, оглавление, нет горизонтального скролла', async ({ page }) => {
      const problems = watchConsole(page)
      const res = await page.goto(`/${locale}/privacy`)
      expect(res?.status()).toBe(200)
      await expect(page.locator('h1')).toBeVisible()
      await expect(page.locator('[data-draft]')).toContainText(draft)
      await expect(page.locator('article section')).toHaveCount(12)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      expect(overflow).toBe(false)
      expect(problems).toEqual([])
    })
  })
}

test('резюме на 390 без горизонтального скролла', async ({ page }) => {
  await page.goto('/ru/resume')
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
})
