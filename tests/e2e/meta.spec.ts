import { expect, test } from '@playwright/test'

// Метаданные, служебные маршруты, 404 и работы типа panel.

test.describe('метаданные страниц', () => {
  for (const path of ['', '/portfolio', '/resume', '/privacy']) {
    test(`/en${path}: canonical, hreflang ru/en/x-default, description, og:image`, async ({ page }) => {
      await page.goto(`/en${path}`)
      const href = (sel: string) => page.locator(sel).getAttribute('href')
      expect(new URL((await href('link[rel="canonical"]'))!).pathname).toBe(`/en${path}`)
      expect(new URL((await href('link[rel="alternate"][hreflang="ru"]'))!).pathname).toBe(`/ru${path}`)
      expect(new URL((await href('link[rel="alternate"][hreflang="en"]'))!).pathname).toBe(`/en${path}`)
      expect(new URL((await href('link[rel="alternate"][hreflang="x-default"]'))!).pathname).toBe(`/ru${path}`)
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{40,}/)
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/en\/opengraph-image/)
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

  test('sitemap.xml: 4 страницы × ru и en', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text()
    expect(xml.match(/<loc>/g)).toHaveLength(8)
    for (const l of ['ru', 'en']) for (const p of ['', '/portfolio', '/resume', '/privacy']) expect(xml).toContain(`/${l}${p}</loc>`)
  })

  test('иконки и картинка Open Graph', async ({ request }) => {
    const icon = await request.get('/icon', { maxRedirects: 0 })
    expect(icon.status()).toBe(200)
    expect(icon.headers()['content-type']).toContain('image/svg+xml')
    expect(await icon.text()).toContain('#C8FF2E')
    const apple = await request.get('/apple-icon', { maxRedirects: 0 })
    expect(apple.status()).toBe(200)
    expect(apple.headers()['content-type']).toBe('image/png')
    for (const l of ['ru', 'en']) {
      const og = await request.get(`/${l}/opengraph-image`)
      expect(og.status()).toBe(200)
      expect(og.headers()['content-type']).toBe('image/png')
    }
  })
})

test.describe('404', () => {
  test('/de отвечает 404 сразу, без редиректа', async ({ request }) => {
    const res = await request.get('/de', { maxRedirects: 0 })
    expect(res.status()).toBe(404)
  })

  for (const [path, lang, h1, home] of [
    ['/ru/nope', 'ru', /Такой страницы/, '/ru'],
    ['/en/a/b', 'en', /There is/, '/en'],
    ['/de', 'ru', /Такой страницы/, '/ru'],
  ] as const) {
    test(`${path}: страница 404 на ${lang}, ссылка на главную`, async ({ page }) => {
      const res = await page.goto(path)
      expect(res?.status()).toBe(404)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.locator('h1:visible')).toHaveText(h1)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
      await page.locator(`[data-nf-lang="${lang}"] a.btn`).click()
      await expect(page).toHaveURL(new RegExp(`${home}$`))
    })
  }
})

test.describe('работы типа panel', () => {
  test('сегмент фильтра, плитка и история с подписью типа', async ({ page }) => {
    await page.goto('/ru/portfolio')
    await page.locator('[data-filter] [data-type="panel"]').click()
    await expect(page.locator('[data-count]')).toContainText('1')
    const tile = page.locator('[data-project][data-type="panel"]')
    await expect(tile).toHaveCount(1)
    await expect(tile).toContainText('Веб-панель')
    await tile.click()
    await expect(page.locator('[data-project-open]')).toContainText('Закрытая панель')
  })

  test('хэш #panel выбирает тип на en', async ({ page }) => {
    await page.goto('/en/portfolio#panel')
    await expect(page.locator('[data-filter] [data-type="panel"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-project][data-type="panel"]')).toContainText('Web panel')
  })
})
