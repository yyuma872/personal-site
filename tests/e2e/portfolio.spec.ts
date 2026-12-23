import { expect, test, type Page } from '@playwright/test'

// Портфолио и страница работы по design/mockups/17-site-pages.html.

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

const CARD = '[data-project]'
const shown = (page: Page) => page.locator(`${CARD}:visible`)
const live = (page: Page) => expect(page.locator('.pub')).toHaveAttribute('data-live', 'on')
const filter = (page: Page, type: string) => page.locator(`[data-filter] [data-f="${type}"]`)
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

for (const locale of ['ru', 'en'] as const) {
  test.describe(`портфолио, ${locale}`, () => {
    test('открывается: 10 работ из базы, консоль чистая', async ({ page }) => {
      const problems = watchConsole(page)
      const res = await page.goto(`/${locale}/portfolio`)
      expect(res?.status()).toBe(200)
      await live(page)
      await expect(page.locator('h1')).toHaveText(locale === 'ru' ? 'Портфолио' : 'Portfolio')
      await expect(shown(page)).toHaveCount(10)
      await expect(page.locator(`${CARD}[data-id="w2"]`)).toHaveAttribute('href', `/${locale}/portfolio/w2`)
      await noOverflow(page)
      await page.waitForTimeout(3500)
      expect(problems).toEqual([])
    })

    for (const [hash, type] of [['web', 'web'], ['bot', 'bot'], ['app', 'app']] as const) {
      test(`хэш #${hash} оставляет только тип ${type}`, async ({ page }) => {
        await page.goto(`/${locale}/portfolio#${hash}`)
        await expect(filter(page, type)).toHaveAttribute('aria-pressed', 'true')
        await expect(page.locator(`${CARD}:not([data-type="${type}"]):visible`)).toHaveCount(0)
        expect(await shown(page).count()).toBeGreaterThanOrEqual(3)
      })
    }

    test('фильтр переключает тип, рисунок в шапке меняется вместе с ним', async ({ page }) => {
      await page.goto(`/${locale}/portfolio`)
      await live(page)
      await filter(page, 'bot').click()
      await expect(shown(page)).toHaveCount(3)
      await expect(page.locator('canvas[data-hero]')).toHaveAttribute('data-art', 'bot')
      await filter(page, '').click()
      await expect(shown(page)).toHaveCount(10)
    })

    test('карточка открывает страницу работы; «назад» возвращает фильтр', async ({ page }) => {
      await page.goto(`/${locale}/portfolio`)
      await live(page)
      await filter(page, 'bot').click()
      await page.locator(`${CARD}[data-id="w2"]`).click()
      await expect(page).toHaveURL(new RegExp(`/${locale}/portfolio/w2$`))
      await expect(page.locator('h1')).toBeFocused()
      await expect(page.locator('#wipe')).toBeHidden()
      await page.locator('.back').click()
      await expect(page).toHaveURL(new RegExp(`/${locale}/portfolio$`))
      await expect(filter(page, 'bot')).toHaveAttribute('aria-pressed', 'true')
      await expect(shown(page)).toHaveCount(3)
      await page.goBack()
      await expect(page).toHaveURL(new RegExp(`/${locale}/portfolio/w2$`))
      await expect(page.locator('h1')).toBeVisible()
      await expect(page.locator('#wipe')).toBeHidden()
      await page.goForward()
      await expect(page).toHaveURL(new RegExp(`/${locale}/portfolio$`))
      await expect(filter(page, 'bot')).toHaveAttribute('aria-pressed', 'true')
    })

    test('страница работы: задача и решение по типу, пометка о примере, следующая работа', async ({ page }) => {
      const problems = watchConsole(page)
      await page.goto(`/${locale}/portfolio/w3`)
      await live(page)
      await expect(page.locator('h1')).toHaveText(locale === 'ru' ? 'Запись на приём' : 'Appointment booking')
      await expect(page.locator('.pair h2')).toHaveText(locale === 'ru' ? ['Задача', 'Решение'] : ['Task', 'Solution'])
      await expect(page.locator('.note')).toContainText(locale === 'ru' ? 'Это пример' : 'This is an example')
      await expect(page.locator('.story dd')).toHaveText(['Mini App', '2026', 'React, WebApp SDK'])
      await expect(page.locator('a.next')).toHaveAttribute('href', `/${locale}/portfolio/w4`)
      await noOverflow(page)
      await page.waitForTimeout(3500)
      expect(problems).toEqual([])
    })
  })
}

test('старая ссылка на историю (#w3) не ломает портфолио', async ({ page }) => {
  await page.goto('/ru/portfolio#w3')
  await live(page)
  await expect(shown(page)).toHaveCount(10)
})

test('неизвестная работа — 404 с меню и ссылкой в портфолио', async ({ page }) => {
  const res = await page.goto('/ru/portfolio/net-takoy')
  expect(res?.status()).toBe(404)
  await expect(page.locator('h1:visible')).toHaveText('Такой страницы нет')
  await expect(page.locator('#rail:visible, #dock:visible')).toHaveCount(1)
})

test.describe('без движения', () => {
  test.use({ reducedMotion: 'reduce' })
  test('переход без квадратов, фильтр работает', async ({ page }) => {
    await page.goto('/ru/portfolio')
    await live(page)
    await filter(page, 'panel').click()
    await expect(shown(page)).toHaveCount(1)
    await page.locator(`${CARD}[data-type="panel"]`).click()
    await expect(page).toHaveURL(/\/ru\/portfolio\/w10$/)
    await expect(page.locator('#wipe')).toBeHidden()
  })
})

test.describe('без JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('работы и ссылки на них читаются', async ({ page }) => {
    await page.goto('/ru/portfolio')
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator(`${CARD} h2`)).toHaveCount(10)
    await page.locator(`${CARD}[data-id="w1"]`).click()
    await expect(page.locator('h1')).toHaveText('Лендинг услуги')
  })
})
