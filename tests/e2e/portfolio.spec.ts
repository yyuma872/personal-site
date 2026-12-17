import { expect, test, type Page } from '@playwright/test'

function watchConsole(page: Page) {
  const problems: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`)
  })
  page.on('pageerror', (e) => problems.push(e.message))
  return problems
}

const TILE = '[data-project]'
const DIALOG = '[data-project-open]'

for (const locale of ['ru', 'en'] as const) {
  test.describe(`портфолио, ${locale}`, () => {
    test('открывается, работ не меньше 6, консоль чистая', async ({ page }) => {
      const problems = watchConsole(page)
      const res = await page.goto(`/${locale}/portfolio`)
      expect(res?.status()).toBe(200)
      await expect(page.locator('h1')).toBeVisible()
      expect(await page.locator(TILE).count()).toBeGreaterThanOrEqual(6)
      await expect(page.locator('main a[data-order]')).toHaveAttribute('href', /^https:\/\/t\.me\/[^?]+\?text=/)
      expect(problems).toEqual([])
    })

    for (const [hash, type] of [['web', 'web'], ['bot', 'bot'], ['app', 'app']] as const) {
      test(`хэш #${hash} оставляет только тип ${type}`, async ({ page }) => {
        await page.goto(`/${locale}/portfolio#${hash}`)
        await expect(page.locator(`${TILE}:not([data-type="${type}"])`)).toHaveCount(0)
        expect(await page.locator(TILE).count()).toBeGreaterThanOrEqual(3)
        await expect(page.locator(`[data-filter] [data-type="${type}"]`)).toHaveAttribute('aria-pressed', 'true')
      })
    }

    test('кнопки фильтра переключают тип и счётчик', async ({ page }) => {
      await page.goto(`/${locale}/portfolio`)
      const all = await page.locator(TILE).count()
      await page.locator('[data-filter] [data-type="bot"]').click()
      await expect(page.locator(`${TILE}:not([data-type="bot"])`)).toHaveCount(0)
      await expect(page.locator('[data-count]')).toContainText('3')
      await page.locator('[data-filter] [data-type="all"]').click()
      await expect(page.locator(TILE)).toHaveCount(all)
    })

    test('клик открывает историю, Escape закрывает и возвращает фокус на карточку', async ({ page }) => {
      await page.goto(`/${locale}/portfolio`)
      const card = page.locator(`${TILE}[data-id="w2"]`)
      await card.click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await expect(dialog).toHaveAttribute('aria-modal', 'true')
      await expect(dialog.locator('h2')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(card).toBeFocused()
    })

    test('хэш #w3 открывает историю при загрузке, Escape убирает хэш', async ({ page }) => {
      await page.goto(`/${locale}/portfolio#w3`)
      await expect(page.locator(DIALOG)).toBeVisible()
      await expect(page.locator(DIALOG)).toHaveAttribute('aria-label', locale === 'ru' ? 'Запись на приём' : 'Appointment booking')
      await page.keyboard.press('Escape')
      await expect(page.locator(DIALOG)).toHaveCount(0)
      await expect(page.locator(`${TILE}[data-id="w3"]`)).toBeFocused()
      expect(new URL(page.url()).hash).toBe('')
    })

    test('фокус заперт в истории', async ({ page }) => {
      await page.goto(`/${locale}/portfolio#w1`)
      await expect(page.locator(DIALOG)).toBeVisible()
      // История сама ставит фокус на «Закрыть» в эффекте после отрисовки; до этого Tab мог уйти из диалога (редкая гонка).
      await expect(page.locator(`${DIALOG} button`).first()).toBeFocused()
      for (const key of [...Array(8).fill('Tab'), ...Array(8).fill('Shift+Tab')]) {
        await page.keyboard.press(key)
        expect(await page.evaluate(() => !!document.activeElement?.closest('[data-project-open]'))).toBe(true)
      }
    })
  })
}

test('reduced motion: история открывается и закрывается', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/ru/portfolio')
  await page.locator(`${TILE}[data-id="w1"]`).click()
  await expect(page.locator(DIALOG)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator(DIALOG)).toHaveCount(0)
})

test('главная: ссылка тизера ведёт к истории работы', async ({ page }) => {
  await page.goto('/ru')
  await page.locator('[data-section=portfolio-teaser] a.row').first().click()
  await expect(page).toHaveURL(/\/ru\/portfolio#w1$/)
  await expect(page.locator(DIALOG)).toBeVisible()
})

test('390: нет горизонтального скролла', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/ru/portfolio')
  await expect(page.locator(TILE).first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
