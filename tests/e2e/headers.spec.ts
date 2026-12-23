import { expect, test, type Page } from '@playwright/test'
import { OWNER_SESSION } from './support/env'

// Заголовки безопасности (задача 8). Публичные страницы статические: CSP без nonce, из next.config.
// Кабинет динамический: CSP с nonce из proxy.ts. Нарушения ловим событием securitypolicyviolation и сообщениями консоли.

type Violations = string[]
declare global {
  interface Window {
    __csp?: Violations
  }
}

async function watch(page: Page) {
  const console_: string[] = []
  page.on('console', (m) => {
    // Сообщения драйвера SwiftShader о производительности (ReadPixels) к странице не относятся.
    if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) console_.push(m.text())
  })
  page.on('pageerror', (e) => console_.push(e.message))
  await page.addInitScript(() => {
    window.__csp = []
    document.addEventListener('securitypolicyviolation', (e) => window.__csp!.push(`${e.violatedDirective} ${e.blockedURI}`))
  })
  return {
    console: console_,
    violations: () => page.evaluate(() => window.__csp ?? []),
  }
}

const COMMON = {
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'cross-origin-opener-policy': 'same-origin',
}

const directive = (csp: string, name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `))

test.describe('публичные страницы', () => {
  for (const path of ['/ru', '/en', '/ru/portfolio', '/ru/portfolio/w1', '/ru/privacy', '/ru/terms', '/ru/resume']) {
    test(`${path}: заголовки и строгий CSP без nonce`, async ({ request }) => {
      const res = await request.get(path)
      expect(res.status()).toBe(200)
      const h = res.headers()
      expect(h).toMatchObject(COMMON)
      // e2e идёт на production-сборке (npm start): HSTS в ответе есть (по http браузер его игнорирует).
      expect(h['strict-transport-security']).toBe('max-age=63072000; includeSubDomains')
      const csp = h['content-security-policy']
      expect(csp).toBeTruthy()
      expect(csp).not.toContain('unsafe-eval')
      expect(csp).not.toContain('nonce-')
      expect(csp).not.toContain('media-src')
      for (const d of ["default-src 'self'", "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"]) {
        expect(directive(csp, d.split(' ')[0])).toBe(d)
      }
    })
  }

  test('главная: холсты и шрифты работают, нарушений CSP и ошибок консоли нет', async ({ page }) => {
    const seen = await watch(page)
    await page.goto('/ru')
    await expect(page.locator('.lp')).toHaveAttribute('data-live', 'on', { timeout: 15_000 })
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    // Шрифты next/font отдаются с того же origin: загрузились, а не упали на запасные.
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts].filter((f) => f.status === 'loaded').length
    })
    expect(loaded).toBeGreaterThan(0)
    await page.waitForLoadState('networkidle')
    expect(await seen.violations()).toEqual([])
    expect(seen.console).toEqual([])
  })

  test('портфолио и резюме: нет нарушений CSP', async ({ page }) => {
    const seen = await watch(page)
    for (const path of ['/ru/portfolio', '/ru/portfolio/w1', '/en/privacy', '/en/terms', '/ru/resume', '/de']) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
    }
    expect(await seen.violations()).toEqual([])
  })

  test('Mini App: media-src для плеера', async ({ request }) => {
    const res = await request.get('/tma')
    expect(directive(res.headers()['content-security-policy'], 'media-src')).toBe("media-src 'self' blob:")
  })

  test('OG-картинка отдаётся как PNG с общими заголовками', async ({ request }) => {
    const res = await request.get('/ru/opengraph-image')
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toBe('image/png')
    expect(res.headers()['x-content-type-options']).toBe('nosniff')
  })
})

test.describe('кабинет', () => {
  test.use({ storageState: OWNER_SESSION })

  test('страница входа и главная: CSP с новым nonce на запрос, inline-скрипт темы с nonce', async ({ page, browser }) => {
    const seen = await watch(page)
    const nonces: string[] = []
    for (const path of ['/dashboard', '/dashboard']) {
      const res = await page.request.get(path)
      const h = res.headers()
      expect(h).toMatchObject(COMMON)
      const csp = h['content-security-policy']
      expect(directive(csp, 'script-src')).toMatch(/^script-src 'self' 'nonce-[^']+' 'strict-dynamic'$/)
      expect(csp).not.toContain('unsafe-eval')
      expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'")
      // e2e идёт на диске: своего origin достаточно.
      expect(directive(csp, 'media-src')).toBe("media-src 'self' blob:")
      nonces.push(/'nonce-([^']+)'/.exec(csp)![1])
    }
    expect(nonces[0]).not.toBe(nonces[1])

    await page.goto('/dashboard')
    await expect(page.locator('[data-dashboard]')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-theme', /dark|light/)
    // Скрипт темы выполнился под CSP: без nonce он был бы заблокирован и data-theme не появился бы.
    expect(await seen.violations()).toEqual([])
    expect(seen.console).toEqual([])

    // Страница входа (без сессии) тоже динамическая и с nonce.
    const anon = await browser.newContext()
    const login = await anon.request.get('/dashboard/login')
    expect(login.headers()['content-security-policy']).toMatch(/'nonce-[^']+'/)
    const body = await login.text()
    expect(body).toMatch(/<script[^>]+nonce="[^"]+"/)
    await anon.close()
  })

  test('разделы кабинета открываются без нарушений CSP', async ({ page }) => {
    const seen = await watch(page)
    for (const path of ['/dashboard', '/dashboard/documents', '/dashboard/portfolio', '/dashboard/projects', '/dashboard/knowledge/graph', '/dashboard/settings']) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
    }
    expect(await seen.violations()).toEqual([])
    expect(seen.console).toEqual([])
  })

  test('/api/documents: общие заголовки есть, CSP страницы не навешивается', async ({ request }) => {
    const res = await request.get('/api/documents')
    expect(res.headers()).toMatchObject(COMMON)
    expect(res.headers()['content-security-policy']).toBeUndefined()
  })
})
