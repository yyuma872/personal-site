import { expect, test, type Page } from '@playwright/test'

// data-theme в момент появления <body>: до гидрации и до первой отрисовки.
async function recordFirstPaintTheme(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __firstTheme?: string | null }
    const mo = new MutationObserver(() => {
      if (document.body && w.__firstTheme === undefined) {
        w.__firstTheme = document.documentElement.getAttribute('data-theme')
        mo.disconnect()
      }
    })
    mo.observe(document, { childList: true, subtree: true })
  })
}
const firstTheme = (page: Page) => page.evaluate(() => (window as unknown as { __firstTheme?: string | null }).__firstTheme)

test.describe('тема', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`режим system следует prefers-color-scheme: ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await recordFirstPaintTheme(page)
      await page.goto('/ru')
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme)
      await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'system')
      expect(await firstTheme(page)).toBe(scheme)
    })
  }

  test('выбор сохраняется после перезагрузки', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/ru')
    // Переключатель темы живёт в раскрытом меню (макет 01-home), на самой главной его нет.
    await page.locator('nav[data-menu-capsule] button[aria-controls]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Светлая' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light')

    await recordFirstPaintTheme(page)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    expect(await firstTheme(page)).toBe('light')
    await page.locator('nav[data-menu-capsule] button[aria-controls]').click()
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Светлая' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('в светлой теме у кнопки заказа фон #486400', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/ru')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(page.locator('[data-order]').first()).toHaveCSS('background-color', 'rgb(72, 100, 0)')
  })
})

test.describe('локали', () => {
  test('/de даёт 404 без редиректа', async ({ request }) => {
    const res = await request.get('/de', { maxRedirects: 0 })
    expect(res.status()).toBe(404)
  })

  test('/ без языка браузера редиректит на /ru', async ({ request }) => {
    const res = await request.get('/', { maxRedirects: 0, headers: { 'accept-language': '' } })
    expect([307, 308]).toContain(res.status())
    expect(new URL(res.headers()['location'], 'http://x').pathname).toBe('/ru')
  })

  for (const [browserLocale, expected] of [['ru-RU', 'ru'], ['en-US', 'en']] as const) {
    test.describe(`браузер ${browserLocale}`, () => {
      test.use({ locale: browserLocale })
      test(`/ открывает /${expected}`, async ({ page }) => {
        await page.goto('/')
        await expect(page).toHaveURL(new RegExp(`/${expected}$`))
      })
    })
  }

  for (const locale of ['ru', 'en']) {
    test(`/${locale}: lang и тексты локали`, async ({ page }) => {
      await page.goto(`/${locale}`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.locator('nav[data-menu-capsule] a[data-order]')).toHaveText(locale === 'ru' ? '[Заказать]' : '[Order]')
    })
  }
})
