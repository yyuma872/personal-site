import { expect, test } from '@playwright/test'

// Резюме, политика и соглашение по design/mockups/17-site-pages.html.

// Консоль чистая: любой ответ >= 400 считается ошибкой.
function watchConsole(page: import('@playwright/test').Page) {
  const problems: string[] = []
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !m.text().startsWith('Failed to load resource')) problems.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`)
  })
  page.on('pageerror', (e) => problems.push(e.message))
  return problems
}
const noOverflow = async (page: import('@playwright/test').Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
const live = (page: import('@playwright/test').Page) => expect(page.locator('.pub')).toHaveAttribute('data-live', 'on')

for (const [locale, h1, draft] of [
  ['ru', /Разработчик/, 'Черновик'],
  ['en', /developer/i, 'Draft'],
] as const) {
  test.describe(`резюме и документы, ${locale}`, () => {
    test('резюме: PDF из документов, заявка ведёт к форме, 12 технологий, образования нет', async ({ page }) => {
      const problems = watchConsole(page)
      const res = await page.goto(`/${locale}/resume`)
      expect(res?.status()).toBe(200)
      await live(page)
      await expect(page.locator('h1')).toHaveText(h1)
      const pdf = page.locator('a[data-pdf]')
      await expect(pdf).toHaveAttribute('href', `/files/resume-${locale}.pdf`)
      await expect(pdf).toHaveAttribute('download', `resume-${locale}.pdf`)
      await expect(page.locator('.cvt .lbtn.line')).toHaveAttribute('href', `/${locale}#ask`)
      await expect(page.locator('[data-stack] b')).toHaveCount(12)
      await expect(page.locator('[data-job]')).toHaveCount(4)
      await expect(page.locator('[data-cert]')).toHaveCount(3)
      await expect(page.locator('main')).not.toContainText(/Образование|Education|заглушка/)
      await noOverflow(page)
      await page.waitForTimeout(3500)
      expect(problems).toEqual([])
    })

    for (const [path, count, art] of [['privacy', 8, 'lock'], ['terms', 8, 'paper']] as const) {
      test(`${path}: пометка черновика, оглавление, нет горизонтального скролла`, async ({ page }) => {
        const problems = watchConsole(page)
        const res = await page.goto(`/${locale}/${path}`)
        expect(res?.status()).toBe(200)
        await live(page)
        await expect(page.locator('h1')).toBeVisible()
        await expect(page.locator('[data-draft]')).toContainText(draft)
        await expect(page.locator('article section')).toHaveCount(count)
        await expect(page.locator(`.dh canvas[data-art="${art}"]`)).toHaveCount(1)
        await expect(page.locator('.tabs [aria-current="page"]')).toHaveAttribute('href', `/${locale}/${path}`)
        await expect(page.locator('main')).not.toContainText('{{')
        await noOverflow(page)

        const phone = page.viewportSize()!.width <= 820
        const summary = page.locator('.toc summary')
        if (phone) {
          await expect(page.locator('[data-go="0"]')).toBeHidden()
          await summary.click()
        } else await expect(summary).toBeHidden()
        await page.locator(`[data-go="${count - 1}"]`).click()
        await expect(page.locator(`#d${count - 1}`)).toBeInViewport()
        await page.waitForTimeout(3500)
        expect(problems).toEqual([])
      })
    }
  })
}
