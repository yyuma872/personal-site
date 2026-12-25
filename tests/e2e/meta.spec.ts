import { expect, test } from '@playwright/test'

// Метаданные, служебные маршруты, 404 и работы типа panel.

test.describe('метаданные страниц', () => {
  for (const path of ['', '/portfolio', '/portfolio/w1', '/resume', '/privacy', '/terms']) {
    test(`/ru${path}: canonical, без hreflang, description, og:image`, async ({ page }) => {
      await page.goto(`/ru${path}`)
      const href = (sel: string) => page.locator(sel).getAttribute('href')
      expect(new URL((await href('link[rel="canonical"]'))!).pathname).toBe(`/ru${path}`)
      await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(0)
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{40,}/)
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/ru\/opengraph-image/)
    })
  }
})

test.describe('служебные маршруты', () => {
  test('robots.txt закрывает /dashboard и /api', async ({ request }) => {
    const text = await (await request.get('/robots.txt')).text()
    expect(text).toContain('Disallow: /dashboard')
    expect(text).toContain('Disallow: /api')
    expect(text).toMatch(/Sitemap: \S+\/sitemap\.xml/)
  })

  test('sitemap.xml: 5 страниц и 10 работ, только ru', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text()
    expect(xml.match(/<loc>/g)).toHaveLength(15)
    for (const p of ['', '/portfolio', '/portfolio/w10', '/resume', '/privacy', '/terms']) expect(xml).toContain(`/ru${p}</loc>`)
    expect(xml).not.toContain('/en')
  })

  test('иконки и картинка Open Graph', async ({ request }) => {
    const icon = await request.get('/icon', { maxRedirects: 0 })
    expect(icon.status()).toBe(200)
    expect(icon.headers()['content-type']).toContain('image/svg+xml')
    const svg = await icon.text()
    expect(svg).toContain('#1B34FF')
    expect(svg).not.toContain('#C8FF2E')
    const apple = await request.get('/apple-icon', { maxRedirects: 0 })
    expect(apple.status()).toBe(200)
    expect(apple.headers()['content-type']).toBe('image/png')
    const og = await request.get('/ru/opengraph-image')
    expect(og.status()).toBe(200)
    expect(og.headers()['content-type']).toBe('image/png')
  })
})

test.describe('404', () => {
  test('/de отвечает 404 сразу, без редиректа', async ({ request }) => {
    const res = await request.get('/de', { maxRedirects: 0 })
    expect(res.status()).toBe(404)
  })

  for (const path of ['/ru/nope', '/en/a/b', '/de']) {
    test(`${path}: страница 404, меню и ссылка на главную`, async ({ page }) => {
      const res = await page.goto(path)
      expect(res?.status()).toBe(404)
      await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
      await expect(page.locator('h1:visible')).toHaveText(/Такой страницы/)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
      await expect(page.locator('#rail:visible, #dock:visible')).toHaveCount(1)
      await page.locator('a.lbtn.inv').click()
      await expect(page).toHaveURL(/\/ru$/)
    })
  }
})

test('выдуманные адреса работ не попадают в кэш страниц: диск ими не забить', async ({ request }) => {
  for (const id of ['nope', 'w999', crypto.randomUUID()]) {
    const res = await request.get(`/ru/portfolio/${id}`)
    expect(res.status()).toBe(404)
    expect(res.headers()['cache-control']).toContain('no-store')
    expect(res.headers()['x-nextjs-cache']).toBeUndefined()
  }
})

test.describe('работы типа panel', () => {
  test('сегмент фильтра, карточка и страница с подписью типа', async ({ page }) => {
    await page.goto('/ru/portfolio')
    await expect(page.locator('.pub')).toHaveAttribute('data-live', 'on')
    await page.locator('[data-filter] [data-f="panel"]').click()
    const card = page.locator('[data-project][data-type="panel"]')
    await expect(page.locator('[data-project]:visible')).toHaveCount(1)
    await expect(card).toContainText('Веб-панель')
    await card.click()
    await expect(page.locator('.pair')).toContainText('Закрытая панель')
  })

  test('хэш #panel выбирает тип', async ({ page }) => {
    await page.goto('/ru/portfolio#panel')
    await expect(page.locator('[data-filter] [data-f="panel"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-project][data-type="panel"]')).toContainText('Веб-панель')
  })
})
