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

// Публичная часть всегда тёмная; переключатель темы остался только в кабинете.
test.describe('тема', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`сайт тёмный при prefers-color-scheme: ${scheme} и сохранённом выборе светлой`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.addInitScript(() => localStorage.setItem('theme', 'light'))
      await recordFirstPaintTheme(page)
      await page.goto('/ru')
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
      expect(await firstTheme(page)).toBe('dark')
      await expect(page.locator('[data-theme-switch]')).toHaveCount(0)
    })

    test(`кабинет в режиме system следует prefers-color-scheme: ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await recordFirstPaintTheme(page)
      await page.goto('/dashboard/login')
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme)
      await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'system')
      expect(await firstTheme(page)).toBe(scheme)
    })
  }

  test('кабинет: выбор сохраняется после перезагрузки', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/dashboard/login')
    const light = page.locator('[data-theme-switch]').getByRole('button', { name: 'Светлая' })
    await light.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light')

    await recordFirstPaintTheme(page)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    expect(await firstTheme(page)).toBe('light')
    await expect(light).toHaveAttribute('aria-pressed', 'true')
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

  for (const [browserLocale, expected] of [['ru-RU', 'ru'], ['en-US', 'ru']] as const) {
    test.describe(`браузер ${browserLocale}`, () => {
      test.use({ locale: browserLocale })
      test(`/ открывает /${expected}`, async ({ page }) => {
        await page.goto('/')
        await expect(page).toHaveURL(new RegExp(`/${expected}$`))
      })
    })
  }

  test('английского нет: старые адреса ведут на те же русские страницы', async ({ page, request }) => {
    for (const [from, to] of [['/en', '/ru'], ['/en/portfolio/w1', '/ru/portfolio/w1'], ['/en/privacy', '/ru/privacy']]) {
      const res = await request.get(from, { maxRedirects: 0 })
      expect(res.status(), from).toBe(307)
      expect(new URL(res.headers()['location'], 'http://x').pathname).toBe(to)
    }
    await page.goto('/en/resume')
    await expect(page).toHaveURL(/\/ru\/resume$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
  })
})
