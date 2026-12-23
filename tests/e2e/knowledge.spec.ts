import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, request as pwRequest, test, type Page } from '@playwright/test'
import { Pool } from 'pg'
import sharp from 'sharp'
import { TEST_DATABASE_URL } from '../setup/db'
import { E2E_BASE_URL, OWNER_SESSION } from './support/env'

// База знаний (этап 2c, задача 2). Страницы общие на владельца: тесты изменения идут по очереди и только в десктопном проекте.
test.use({ storageState: OWNER_SESSION })

const STORAGE = path.resolve('.data/storage/private/kb')
const pool = new Pool({ connectionString: TEST_DATABASE_URL })
const status = (page: Page) => page.locator('[data-save-status]')
const editor = (page: Page) => page.locator('.bn-editor')
const pageId = (page: Page) => new URL(page.url()).pathname.split('/').pop()!
const png = () => sharp({ create: { width: 24, height: 16, channels: 3, background: '#c8ff2e' } }).png().toBuffer()
// Файлы картинок страницы в хранилище (пустой каталог после удаления не в счёт).
const files = (id: string) => readdir(path.join(STORAGE, id), { recursive: true }).catch(() => [] as string[])

// Печатаем и ждём цикла «есть несохранённое» → «Сохранено в ЧЧ:ММ»: на открытой странице уже показано время загрузки.
async function typeAndSave(page: Page, text: string) {
  await editor(page).click()
  await page.keyboard.type(text)
  await expect(status(page)).toHaveAttribute('data-state', 'dirty')
  await expect(status(page)).toHaveAttribute('data-state', 'saved', { timeout: 5000 })
  await expect(status(page)).toHaveText(/Сохранено в \d{2}:\d{2}/)
}

async function newRoot(page: Page, title: string) {
  await page.goto('/dashboard/knowledge')
  await page.getByRole('button', { name: 'Новая страница', exact: true }).first().click()
  await page.waitForURL(/\/dashboard\/knowledge\/[0-9a-f-]{36}$/)
  const t = page.getByLabel('Название страницы')
  await t.fill(title)
  await expect(status(page)).toHaveAttribute('data-state', 'saved', { timeout: 5000 })
}

test.describe('база знаний', () => {
  test.describe.configure({ mode: 'serial' })
  test.skip(({ isMobile }) => isMobile, 'общие страницы: изменения только в десктопном проекте')
  let rootId = ''
  let childId = ''

  test.afterAll(async () => {
    if (!pool.ended) await pool.end()
  })

  test('страница и вложенная: текст сохраняется через секунду и переживает перезагрузку', async ({ page }) => {
    await newRoot(page, 'Заметки E2E')
    rootId = pageId(page)
    await typeAndSave(page, 'Первый абзац про запуск')

    await page.getByRole('button', { name: 'Создать внутри «Заметки E2E»' }).click()
    await page.getByRole('menuitem', { name: 'Страница' }).click()
    await page.waitForURL((u) => !u.pathname.endsWith(rootId))
    childId = pageId(page)
    await page.getByLabel('Название страницы').fill('Вложенная E2E')
    await typeAndSave(page, 'Текст вложенной')

    const tree = page.getByRole('navigation', { name: 'Дерево страниц' })
    await expect(tree.locator(`[data-tree-node="${rootId}"] [data-tree-node="${childId}"]`)).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Путь' })).toContainText('Заметки E2E')

    await page.reload()
    await expect(editor(page)).toContainText('Текст вложенной')
    await expect(page.getByLabel('Название страницы')).toHaveValue('Вложенная E2E')
    await page.goto(`/dashboard/knowledge/${rootId}`)
    await expect(editor(page)).toContainText('Первый абзац про запуск')
  })

  test('«/» открывает меню на русском, «Чек-лист» вставляет чек-лист', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${rootId}`)
    await editor(page).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    const menu = page.locator('.bn-suggestion-menu')
    await expect(menu).toBeVisible()
    for (const name of ['Заголовок', 'Список', 'Цитата', 'Код', 'Изображение', 'Чек-лист', 'Страница']) {
      await expect(menu.getByText(name, { exact: true }).first()).toBeVisible()
    }
    await menu.getByText('Чек-лист', { exact: true }).click()
    await expect(page.locator('[data-content-type="checkListItem"]')).toHaveCount(1)
    await page.keyboard.type('Позвонить')
    await expect(status(page)).toHaveAttribute('data-state', 'saved', { timeout: 5000 })
  })

  test('вставленная ссылка javascript: не становится рабочей', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${rootId}`)
    await editor(page).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await editor(page).evaluate((el) => {
      const data = new DataTransfer()
      data.setData('text/html', '<p>Ссылка: <a href="javascript:alert(1)">злая</a> и <a href="https://example.com/ok">добрая</a></p>')
      data.setData('text/plain', 'Ссылка: злая и добрая')
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await expect(editor(page)).toContainText('добрая')
    await expect(editor(page).locator('a[href^="https://example.com"]')).toHaveCount(1)
    await expect(editor(page).locator('a[href*="javascript" i]')).toHaveCount(0)
    await expect(status(page)).toHaveAttribute('data-state', 'saved', { timeout: 5000 })
    const { rows } = await pool.query('select content::text as c from pages where id = $1', [rootId])
    expect(rows[0].c).not.toMatch(/javascript:/i)
  })

  test('картинка: загрузка через меню, видна после перезагрузки, API закрыт для чужих', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${rootId}`)
    await editor(page).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await page.locator('.bn-suggestion-menu').getByText('Изображение', { exact: true }).click()
    await page.getByRole('tab', { name: 'Загрузить' }).click()
    await page.locator('.bn-file-panel input[type="file"], .bn-panel input[type="file"]').first().setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: await png() })
    const img = editor(page).locator('img[src^="/api/kb/images/"]')
    await expect(img).toBeVisible()
    await expect(status(page)).toHaveAttribute('data-state', 'saved', { timeout: 5000 })
    const src = (await img.getAttribute('src'))!
    expect(src).toMatch(new RegExp(`^/api/kb/images/${rootId}/[0-9a-f-]{36}\\.webp$`))

    await page.reload()
    const again = editor(page).locator('img[src^="/api/kb/images/"]')
    await expect(again).toBeVisible()
    expect(await again.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(24)

    const own = await page.request.get(src)
    expect(own.status()).toBe(200)
    expect(own.headers()['content-type']).toBe('image/webp')
    expect(own.headers()['cache-control']).toBe('private, max-age=3600')
    expect(own.headers()['x-content-type-options']).toBe('nosniff')
    expect((await page.request.get(`/api/kb/images/${rootId}/..%2F..%2Fx.webp`)).status()).toBe(404)
    expect((await page.request.get(`/api/kb/images/${rootId}/x.webp`)).status()).toBe(404)

    const anon = await pwRequest.newContext({ baseURL: E2E_BASE_URL, storageState: { cookies: [], origins: [] } })
    expect((await anon.get(src)).status()).toBe(401)
    expect((await anon.post('/api/kb/images', { multipart: { pageId: rootId, file: { name: 'a.png', mimeType: 'image/png', buffer: await png() } } })).status()).toBe(401)
    await anon.dispose()

    // Тип по сигнатуре, а не по имени и заявленному типу; размер до 4 МБ.
    const post = (file: { name: string; mimeType: string; buffer: Buffer }) =>
      page.request.post('/api/kb/images', { multipart: { pageId: rootId, file }, headers: { 'sec-fetch-site': 'same-origin' } })
    expect((await post({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') })).status()).toBe(415)
    expect((await post({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.concat([await png(), Buffer.alloc(4 * 1024 * 1024)]) })).status()).toBe(413)
  })

  test('конфликт версии: плашка «обновить», ввод не теряется', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${childId}`)
    await expect(editor(page)).toContainText('Текст вложенной')
    await pool.query('update pages set version = version + 1 where id = $1', [childId])
    await editor(page).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' и ещё правка')
    await expect(page.locator('[data-conflict]')).toContainText('Страница изменена в другой вкладке — обновить')
    await expect(editor(page)).toContainText('и ещё правка')
  })

  test('удаление ветки: подтверждение, поддерево и картинки удалены', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${rootId}`)
    expect((await files(rootId)).length).toBeGreaterThan(0)
    await page.locator('[data-page-delete]').click()
    const dialog = page.locator('dialog[open]')
    await expect(dialog).toContainText('Вместе с ней удалятся 1 вложенную страницу')
    await dialog.getByRole('button', { name: 'Отмена' }).click()
    await expect(dialog).toHaveCount(0)
    expect((await pool.query('select 1 from pages where id = $1', [rootId])).rowCount).toBe(1)

    await page.locator('[data-page-delete]').click()
    await page.locator('[data-confirm-delete]').click()
    await page.waitForURL(/\/dashboard\/knowledge$/)
    await expect(page.locator(`[data-tree-node="${rootId}"]`)).toHaveCount(0)
    expect((await pool.query('select 1 from pages where id = any($1)', [[rootId, childId]])).rowCount).toBe(0)
    expect(await files(rootId)).toHaveLength(0)
  })
})

test('узкое окно: меню кабинета сжато до иконок, дерево страниц на экране и сворачивается', async ({ page, isMobile }) => {
  test.skip(isMobile, 'ширину окна задаёт сам тест')
  const sidebar = page.locator('[data-shell-sidebar]')
  const tree = page.locator('[data-kb-tree]')
  for (const width of [770, 880, 1023]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/dashboard/knowledge')
    await expect(tree).toBeInViewport({ ratio: 1 })
    expect((await sidebar.boundingBox())!.width).toBeLessThanOrEqual(64)
    expect((await tree.boundingBox())!.x).toBeGreaterThan(64)
    await expect(sidebar.getByRole('link', { name: 'База знаний' })).toHaveAttribute('aria-current', 'page')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  }
  // Подсказка с названием видна при наведении.
  await sidebar.getByRole('link', { name: 'Проекты' }).hover()
  await expect(sidebar.getByRole('link', { name: 'Проекты' }).locator('.l-full')).toHaveCSS('opacity', '1')
  await page.getByRole('button', { name: 'Скрыть страницы' }).click()
  await expect(tree).toBeHidden()
  await page.setViewportSize({ width: 1200, height: 900 })
  expect((await sidebar.boundingBox())!.width).toBeGreaterThan(200)
})

test.describe('база знаний на телефоне', () => {
  test.skip(({ isMobile }) => !isMobile, 'шторка только на узком экране')

  test('дерево открывается шторкой, ссылка ведёт на страницу и закрывает шторку', async ({ page }) => {
    await page.goto('/dashboard/knowledge')
    const tree = page.locator('[data-kb-tree]')
    await expect(tree).toBeHidden()
    await page.getByRole('button', { name: 'Показать страницы' }).click()
    await expect(tree).toBeVisible()
    await tree.getByRole('button', { name: 'Создать в корне' }).click()
    await page.getByRole('menuitem', { name: 'Страница' }).click()
    await page.waitForURL(/\/dashboard\/knowledge\/[0-9a-f-]{36}$/)
    await expect(tree).toBeHidden()
    const id = pageId(page)
    await page.getByRole('button', { name: 'Показать страницы' }).click()
    await expect(tree.locator(`[data-tree-node="${id}"]`)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tree).toBeHidden()
  })
})
