import { expect, test, type Page } from '@playwright/test'

type ParticlesApi = { count: number; snapshot(): number[]; state(): { introDone: boolean } }
declare global {
  interface Window { __particles?: ParticlesApi }
}

const HOST = '[data-scene-particles]'

function collectProblems(page: Page) {
  const problems: string[] = []
  page.on('console', (m) => {
    // Страницы /portfolio пока нет (появится в задаче портфолио): prefetch ссылок капсулы и спутника даёт 404. Убрать после неё.
    if (m.location().url.includes('/portfolio?_rsc=')) return
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text())
  })
  page.on('pageerror', (e) => problems.push(e.message))
  return problems
}

const waitGl = (page: Page) => expect(page.locator(HOST)).toHaveAttribute('data-gl', /ok|off/, { timeout: 15_000 })

test.describe('hero: DEPLOY из частиц', () => {
  test('canvas на месте, частицы рисуются, текст DEPLOY в h1 для чтения с экрана', async ({ page }) => {
    await page.goto('/ru')
    await expect(page.locator('[data-section=hero] h1 [data-brand][aria-label="DEPLOY"]')).toHaveCount(1)
    await expect(page.locator(HOST)).toHaveAttribute('data-gl', 'ok', { timeout: 15_000 })
    await expect(page.locator(`${HOST} canvas`)).toHaveCount(1)
    await expect(page.locator('html')).toHaveAttribute('data-particles', 'on')
  })

  test('без WebGL виден текстовый DEPLOY, консоль чистая', async ({ page }) => {
    const problems = collectProblems(page)
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext
      // @ts-expect-error подмена перегруженного метода
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        return type.startsWith('webgl') ? null : orig.call(this, type, ...(rest as []))
      }
    })
    await page.goto('/ru')
    await expect(page.locator(HOST)).toHaveAttribute('data-gl', 'off', { timeout: 15_000 })
    await expect(page.locator(`${HOST} canvas`)).toHaveCount(0)
    const word = page.locator('[data-brand] .wm-line')
    await expect(word).toBeVisible()
    await expect(word).toHaveText('DEPLOY')
    await expect.poll(() => word.evaluate((el) => getComputedStyle(el).color)).not.toMatch(/, 0\)$|transparent/)
    expect(problems).toEqual([])
  })

  test('подгрузка частиц не сдвигает вёрстку hero', async ({ page }) => {
    await page.goto('/ru')
    await page.evaluate(() => document.fonts.ready)
    const before = await page.locator('.sats').boundingBox()
    await waitGl(page)
    const after = await page.locator('.sats').boundingBox()
    expect(after).toEqual(before)
  })

  test('reduced motion: после загрузки частицы стоят на месте', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/ru')
    await expect(page.locator(HOST)).toHaveAttribute('data-gl', 'ok', { timeout: 15_000 })
    await page.mouse.move(400, 200)
    const a = await page.evaluate(() => window.__particles!.snapshot())
    await page.waitForTimeout(600)
    await page.mouse.move(700, 250)
    const b = await page.evaluate(() => window.__particles!.snapshot())
    expect(a.length).toBeGreaterThan(0)
    expect(b).toEqual(a)
  })

  test('на 390 частиц меньше, чем на 1440', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/ru')
    await expect(page.locator(HOST)).toHaveAttribute('data-gl', 'ok', { timeout: 15_000 })
    const wide = Number(await page.locator(HOST).getAttribute('data-count'))
    await page.setViewportSize({ width: 390, height: 844 })
    await page.reload()
    await expect(page.locator(HOST)).toHaveAttribute('data-gl', 'ok', { timeout: 15_000 })
    const narrow = Number(await page.locator(HOST).getAttribute('data-count'))
    expect(wide).toBeGreaterThanOrEqual(6000)
    expect(narrow).toBeLessThanOrEqual(5000)
    expect(narrow).toBeLessThan(wide)
  })

  test('хореография скролла: hero → cloud → hidden → reassemble', async ({ page }) => {
    await page.goto('/ru')
    await expect(page.locator(HOST)).toHaveAttribute('data-gl', 'ok', { timeout: 15_000 })
    const scene = page.locator('.scene')
    await expect(scene).toHaveAttribute('data-scene-state', 'hero')
    const to = (sel: string) => page.evaluate((s) => window.scrollTo(0, document.querySelector(s)!.getBoundingClientRect().top + scrollY), sel)
    await to('[data-scene-anchor=about]')
    await expect(scene).toHaveAttribute('data-scene-state', 'cloud')
    await to('[data-scene-anchor=works]')
    await expect(scene).toHaveAttribute('data-scene-state', 'hidden')
    await to('[data-scene-anchor=order]')
    await expect(scene).toHaveAttribute('data-scene-state', 'reassemble')
  })
})
