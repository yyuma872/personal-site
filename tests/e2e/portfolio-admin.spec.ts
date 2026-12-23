import { expect, request as pwRequest, test, type Page } from '@playwright/test'
import { E2E_BASE_URL, OWNER_SESSION } from './support/env'

// Портфолио в кабинете (задача 7). Таблица works общая с публичными страницами и тестами 2a, поэтому
// спецификация идёт отдельным проектом works-admin после десктопного и мобильного, по очереди. Свои работы удаляет сама.
test.use({ storageState: OWNER_SESSION })
test.describe.configure({ mode: 'serial' })

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const A = 'Е2Е первая работа'
const B = 'Е2Е вторая работа'

async function addWork(page: Page, ru: string, en: string, opts: { show?: boolean; type?: string } = {}) {
  await page.locator('[data-work-add]').click()
  const form = page.locator('[data-work-form]')
  await form.locator('input[name="title"]').fill(ru)
  await form.locator('textarea[name="summary"]').fill(`Описание: ${ru}`)
  await form.locator('[data-lang="en"]').click()
  await form.locator('input[name="title"]').fill(en)
  await form.locator('textarea[name="summary"]').fill(`Summary: ${en}`)
  if (opts.type) await form.getByText(opts.type, { exact: true }).click()
  await form.locator('input[name="stack"]').fill('Next.js, Postgres')
  if (opts.show === false) await form.locator('[data-form-visible]').click()
  await form.locator('[data-save]').click()
  await expect(page.locator('[data-work-form]')).toHaveCount(0)
}

const row = (page: Page, title: string) => page.locator('[data-work-item]', { hasText: title })
const publicTitles = async (page: Page, locale = 'ru') => {
  await page.goto(`/${locale}/portfolio`)
  return page.locator('[data-project]').allInnerTexts()
}

test.describe('портфолио в кабинете', () => {

  test('без входа раздел уводит на вход', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const page = await ctx.newPage()
    await page.goto('/dashboard/portfolio')
    await expect(page).toHaveURL(/\/dashboard\/login/)
    await ctx.close()
  })

  test('список из БД: 10 работ после seed, счётчик «на сайте»', async ({ page }) => {
    await page.goto('/dashboard/portfolio')
    await expect(page.locator('[data-work-item]')).toHaveCount(10)
    await expect(page.locator('[data-visible-count]')).toHaveText('10 из 10')
    await expect(page.locator('[data-save-order]')).toBeDisabled()
  })

  test('новая работа с «На сайте» появляется на /ru/portfolio и /en/portfolio, снятая отметка её скрывает', async ({ page }) => {
    await page.goto('/dashboard/portfolio')
    await addWork(page, A, 'E2E first work', { type: 'Telegram-бот' })
    await expect(page.locator('[data-toast]')).toContainText('Работа добавлена')
    await expect(row(page, A)).toBeVisible()
    await expect(page.locator('[data-visible-count]')).toHaveText('11 из 11')

    expect((await publicTitles(page)).some((t) => t.includes(A))).toBe(true)
    expect((await publicTitles(page, 'en')).some((t) => t.includes('E2E first work'))).toBe(true)

    await page.goto('/dashboard/portfolio')
    const sw = row(page, A).locator('[data-work-visible]')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    await expect(page.locator('[data-visible-count]')).toHaveText('10 из 11')
    expect((await publicTitles(page)).some((t) => t.includes(A))).toBe(false)
    expect((await publicTitles(page, 'en')).some((t) => t.includes('E2E first work'))).toBe(false)

    await page.goto('/dashboard/portfolio')
    await row(page, A).locator('[data-work-visible]').click()
    await expect.poll(async () => (await publicTitles(page)).some((t) => t.includes(A))).toBe(true)
  })

  test('форма проверяет поля: пустое название и чужая ссылка', async ({ page }) => {
    await page.goto('/dashboard/portfolio')
    await page.locator('[data-work-add]').click()
    const form = page.locator('[data-work-form]')
    await form.locator('input[name="link"]').fill('javascript:alert(1)')
    await form.locator('[data-save]').click()
    await expect(form.locator('[data-field="title"] [data-field-error]')).toBeVisible()
    await form.locator('[data-lang="en"]').click()
    await expect(form.locator('[data-field="title"] [data-field-error]')).toBeVisible()
    await expect(form.locator('[data-field="link"] [data-field-error]')).toContainText('https://')
    await page.keyboard.press('Escape')
    await expect(form).toHaveCount(0)
    await expect(page.locator('[data-work-item]')).toHaveCount(11)
  })

  test('порядок перетаскиванием сохраняется и виден на сайте', async ({ page }) => {
    await page.goto('/dashboard/portfolio')
    await addWork(page, B, 'E2E second work')
    const titles = () => page.locator('[data-work-title]').allInnerTexts()
    const before = await titles()
    expect(before.slice(-2)).toEqual([A, B])

    const handle = row(page, B).locator('[data-drag-handle]')
    await handle.scrollIntoViewIfNeeded() // 12 строк не помещаются в экран: мышь работает только в видимой части
    const target = row(page, A)
    const h = (await handle.boundingBox())!
    const t = (await target.boundingBox())!
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
    await page.mouse.down()
    await page.mouse.move(h.x + h.width / 2, h.y - 10, { steps: 5 })
    await page.mouse.move(h.x + h.width / 2, t.y + 10, { steps: 15 })
    await page.mouse.up()
    await expect.poll(async () => (await titles()).slice(-2)).toEqual([B, A])

    await expect(page.locator('[data-save-order]')).toBeEnabled()
    await page.locator('[data-save-order]').click()
    await expect(page.locator('[data-toast]')).toContainText('Порядок сохранён')
    await expect(page.locator('[data-save-order]')).toBeDisabled()

    await page.reload()
    expect((await titles()).slice(-2)).toEqual([B, A])
    const pub = await publicTitles(page)
    const at = (s: string) => pub.findIndex((x) => x.includes(s))
    expect(at(B)).toBeGreaterThan(-1)
    expect(at(B)).toBeLessThan(at(A))
  })

  test('обложка: файл по сигнатуре, публичная отдача /media/works, неверный файл отклоняется', async ({ page }) => {
    await page.goto('/dashboard/portfolio')
    await row(page, A).locator('[data-work-edit]').click()
    const form = page.locator('[data-work-form]')
    const input = form.locator('[data-cover-input]')
    await input.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]) })
    await expect(form.locator('[data-field="cover"] [data-field-error]')).toContainText('до 4 МБ')
    await input.setInputFiles({ name: 'x.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') })
    await expect(form.locator('[data-field="cover"] [data-field-error]')).toContainText('PNG, JPG или WebP')
    await input.setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG })
    await expect(form.locator('[data-work-preview] .sc-cover img')).toBeVisible()
    await form.locator('[data-save]').click()
    await expect(page.locator('[data-toast]')).toContainText('Изменения сохранены')

    const src = await row(page, A).locator('.work-cover img').getAttribute('src')
    expect(src).toMatch(/^\/media\/works\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/)
    const anon = await pwRequest.newContext({ baseURL: E2E_BASE_URL, storageState: { cookies: [], origins: [] } })
    const res = await anon.get(src!)
    expect(res.status()).toBe(200)
    // Сервер перекодирует обложку в WebP без метаданных (аудит 2b, L4).
    expect(res.headers()['content-type']).toBe('image/webp')
    expect(res.headers()['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(res.headers()['x-content-type-options']).toBe('nosniff')
    expect(Buffer.from(await res.body()).subarray(8, 12).toString()).toBe('WEBP')
    for (const bad of ['/media/works/..%2F..%2Fpackage.json', '/media/works/documents/x.png', '/media/works/x/y/z.png']) {
      expect((await anon.get(bad)).status(), bad).toBe(404)
    }
    await anon.dispose()

    await page.goto('/ru/portfolio')
    const card = page.locator('[data-project]', { hasText: A })
    await expect(card.locator(`.cov img[src="${src}"]`)).toHaveCount(1)
    // Страница работы, добавленной после сборки, открывается, картинка стоит в шапке вместо рисунка.
    await page.goto((await card.getAttribute('href'))!)
    await expect(page.locator('h1')).toHaveText(A)
    await expect(page.locator(`.ph img.shot[src="${src}"]`)).toBeVisible()
  })

  test('публичные страницы остаются статическими с кэшем по тегу', async () => {
    const anon = await pwRequest.newContext({ baseURL: E2E_BASE_URL, storageState: { cookies: [], origins: [] } })
    for (const p of ['/ru', '/en', '/ru/portfolio', '/en/portfolio', '/ru/portfolio/w1']) {
      const res = await anon.get(p)
      expect(res.status()).toBe(200)
      expect(res.headers()['cache-control'], p).toMatch(/s-maxage=\d+/)
      expect(res.headers()['cache-control'], p).not.toMatch(/no-store|private/)
    }
    await anon.dispose()
  })

  test('удаление: работы и файл обложки уходят, сайт возвращается к 10 работам', async ({ page }) => {
    await page.goto('/dashboard/portfolio')
    for (const title of [A, B]) {
      await row(page, title).locator('[data-work-edit]').click()
      await page.locator('[data-delete]').click()
      await page.locator('[data-delete]').click() // второе нажатие подтверждает
      await expect(page.locator('[data-toast]')).toContainText('Работа удалена')
      await expect(row(page, title)).toHaveCount(0)
    }
    await expect(page.locator('[data-work-item]')).toHaveCount(10)
    expect((await publicTitles(page)).length).toBe(10)
  })
})
