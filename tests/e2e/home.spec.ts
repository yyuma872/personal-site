import { expect, test, type Page } from '@playwright/test'

const HOST = '[data-scene-particles]'
const toSection = (page: Page, name: string) =>
  page.evaluate((s) => window.scrollTo(0, document.querySelector(`[data-section=${s}]`)!.getBoundingClientRect().top + scrollY), name)

test.describe('главная: секции после hero', () => {
  test('порядок hero → about → services → works → order, якоря сцены на своих секциях', async ({ page }) => {
    await page.goto('/ru')
    const ids = await page.locator('main > section[data-section]').evaluateAll((ss) => ss.map((s) => (s as HTMLElement).dataset.section))
    expect(ids).toEqual(['hero', 'about', 'build', 'portfolio-teaser', 'cta'])
    await expect(page.locator('[data-section=about]')).toHaveAttribute('data-scene-anchor', 'about')
    await expect(page.locator('[data-section=portfolio-teaser]')).toHaveAttribute('data-scene-anchor', 'works')
    await expect(page.locator('[data-section=cta]')).toHaveAttribute('data-scene-anchor', 'order')
    await expect(page.locator('[data-section=cta] [data-cta-word]')).toHaveCount(1)
    // Спутник «Что я делаю?» ведёт к блоку услуг.
    await expect(page.locator('#build')).toHaveAttribute('data-section', 'build')
  })

  test('обо мне: четыре фразы, карточка $ whoami и ссылка на резюме', async ({ page }) => {
    await page.goto('/ru')
    const about = page.locator('[data-section=about]')
    await expect(about.locator('h2 .hl')).toHaveText('весь')
    await expect(about.locator('.phrase')).toHaveCount(4)
    await expect(about.locator('.whoami dt').first()).toHaveText('$ whoami')
    await expect(about.locator('a[data-resume-link]')).toHaveAttribute('href', '/ru/resume')
    await expect(about.locator('a[data-resume-link]')).toHaveText('[Резюме] →')
  })

  test('собираю продукт: четыре команды от $ site до $ deploy', async ({ page }) => {
    await page.goto('/en')
    const keys = page.locator('[data-section=build] .cmd .k')
    await expect(keys).toHaveText(['$ site', '$ bot', '$ mini-app', '$ deploy'])
  })

  test('тизер работ: три работы и ссылки в портфолио на языке страницы', async ({ page }) => {
    for (const [locale, title] of [['ru', 'Лендинг услуги'], ['en', 'Service landing page']] as const) {
      await page.goto(`/${locale}`)
      const teaser = page.locator('[data-section=portfolio-teaser]')
      const rows = teaser.locator('a.row')
      await expect(rows).toHaveCount(3)
      await expect(rows.first().locator('.t')).toHaveText(title)
      expect(await rows.evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(
        ['w1', 'w2', 'w3'].map((id) => `/${locale}/portfolio#${id}`),
      )
      await expect(teaser.locator('a[data-portfolio-all]')).toHaveAttribute('href', `/${locale}/portfolio`)
    }
  })

  test('облако частиц гаснет у работ и собирается в DEPLOY у заказа', async ({ page }) => {
    await page.goto('/ru')
    await expect(page.locator(HOST)).toHaveAttribute('data-gl', 'ok', { timeout: 15_000 })
    const scene = page.locator('.scene')
    await toSection(page, 'about')
    await expect(scene).toHaveAttribute('data-scene-state', 'cloud')
    await toSection(page, 'portfolio-teaser')
    await expect(scene).toHaveAttribute('data-scene-state', 'hidden')
    await toSection(page, 'cta')
    await expect(scene).toHaveAttribute('data-scene-state', 'reassemble')
  })

  test('блок заказа: кнопка ведёт в Telegram с текстом на языке страницы', async ({ page }) => {
    await page.goto('/ru')
    const btn = page.locator('[data-section=cta] a[data-order]')
    await expect(btn).toHaveText('[Написать в Telegram]')
    await expect(btn).toHaveAttribute('href', /^https:\/\/t\.me\/\w+\?text=%D0/)
  })
})

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('фразы «Обо мне» видны сразу, без проявления', async ({ page }) => {
    await page.goto('/ru')
    const ops = await page.locator('[data-section=about] .phrase').evaluateAll((ps) => ps.map((p) => getComputedStyle(p).opacity))
    expect(ops).toEqual(['1', '1', '1', '1'])
  })
})
