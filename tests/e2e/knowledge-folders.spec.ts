import { expect, test, type Page } from '@playwright/test'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { OWNER_SESSION } from './support/env'

// Папки, теги, сортировка и перетаскивание. Свои записи с префиксом, в конце убираются вместе с режимом сортировки.
test.use({ storageState: OWNER_SESSION })

// Не закрывается: блоки файла идут отдельными группами, иногда в одном воркере, и закрытый в первой пул ломал вторую.
const pool = new Pool({ connectionString: TEST_DATABASE_URL })
const PREFIX = 'Папки E2E'
const TAG = 'метка-e2e'
const clean = async () => {
  await pool.query('delete from pages where title like $1', [`${PREFIX}%`])
  await pool.query('delete from tags where name like $1', [`${TAG}%`])
  await pool.query("delete from site_settings where key = 'kb_sort'")
}
const insert = async (title: string, position: number, kind = 'page'): Promise<string> =>
  (await pool.query('insert into pages (title, position, kind) values ($1, $2, $3) returning id', [title, position, kind])).rows[0].id
const one = async (id: string) => (await pool.query('select parent_id, position, kind from pages where id = $1', [id])).rows[0]
const row = (page: Page, id: string) => page.locator(`[data-tree-node="${id}"] > .t-row`)
const saved = (page: Page) => expect(page.locator('[data-save-status]')).toHaveAttribute('data-state', 'saved', { timeout: 5000 })

test.describe('папки, теги, сортировка', () => {
  test.describe.configure({ mode: 'serial' })
  let folderId = ''
  let childId = ''

  test.beforeAll(clean)
  test.afterAll(clean)

  test('папка из меню в корне: без редактора, страница внутри, список содержимого', async ({ page }) => {
    await page.goto('/dashboard/knowledge')
    await page.getByRole('button', { name: 'Создать в корне' }).click()
    await page.getByRole('menuitem', { name: 'Папка' }).click()
    await page.waitForURL(/\/dashboard\/knowledge\/[0-9a-f-]{36}$/)
    folderId = page.url().split('/').pop()!
    await expect(page.locator('[data-folder]')).toBeVisible()
    await expect(page.locator('.bn-editor')).toHaveCount(0)
    await expect(page.locator('[data-page-export]')).toHaveCount(0)
    await page.getByLabel('Название папки').fill(`${PREFIX} проекты`)
    await saved(page)
    expect((await one(folderId)).kind).toBe('folder')

    await page.locator('[data-folder]').getByRole('button', { name: 'Новая страница' }).click()
    await page.waitForURL((u) => !u.pathname.endsWith(folderId))
    childId = page.url().split('/').pop()!
    await page.getByLabel('Название страницы').fill(`${PREFIX} план`)
    await saved(page)
    expect((await one(childId)).parent_id).toBe(folderId)

    await row(page, folderId).getByRole('link').click()
    await expect(page.locator(`[data-folder-item="${childId}"]`)).toContainText(`${PREFIX} план`)
  })

  test('тег: создать Enter, фильтр с путём, поиск по тегу, убрать', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${childId}`)
    const tags = page.locator('[data-tag-row]')
    await tags.getByRole('button', { name: 'Тег' }).click()
    await page.getByLabel('Название тега').fill(TAG)
    await page.keyboard.press('Enter')
    await expect(tags).toContainText(TAG)

    const filter = page.locator('[data-tag-filter]')
    await filter.getByRole('button', { name: TAG }).click()
    const hit = page.locator(`[data-filter-hit="${childId}"]`)
    await expect(hit).toContainText(`${PREFIX} проекты`)
    await expect(page.locator('[data-filter-hit]')).toHaveCount(1)
    await filter.getByRole('button', { name: 'Сбросить' }).click()
    await expect(row(page, folderId)).toBeVisible()

    await page.getByRole('button', { name: 'Поиск', exact: true }).click()
    await page.keyboard.type(TAG)
    await expect(page.locator('[data-search-hit]')).toContainText([`${PREFIX} план`])
    await page.keyboard.press('Escape')

    await filter.getByRole('button', { name: 'Управление тегами' }).click()
    const manager = page.locator('[data-tag-manager]')
    const name = manager.getByLabel(`Название тега «${TAG}»`)
    await name.fill(`${TAG}-2`)
    await name.press('Enter')
    await manager.getByRole('group', { name: `Цвет тега «${TAG}-2»` }).getByRole('button', { name: 'красный' }).click()
    await expect.poll(async () => (await pool.query('select color from tags where name = $1', [`${TAG}-2`])).rows[0]?.color).toBe('red')
    await manager.getByRole('button', { name: 'Готово' }).click()

    await tags.getByRole('button', { name: `Убрать тег «${TAG}-2»` }).click()
    await expect.poll(async () => (await pool.query('select 1 from page_tags where page_id = $1', [childId])).rowCount).toBe(0)
  })

  test('перетаскивание: порядок между строками и внутрь папки', async ({ page }) => {
    const a = await insert(`${PREFIX} drag A`, 9201)
    const b = await insert(`${PREFIX} drag B`, 9202)
    await page.goto('/dashboard/knowledge')
    await expect(row(page, a)).toHaveAttribute('draggable', 'true')
    await row(page, b).dragTo(row(page, a), { targetPosition: { x: 60, y: 3 } })
    await expect.poll(async () => (await one(b)).position < (await one(a)).position).toBe(true)
    await row(page, b).dragTo(row(page, folderId), { targetPosition: { x: 60, y: 16 } })
    await expect.poll(async () => (await one(b)).parent_id).toBe(folderId)
    await expect(page.locator(`[data-tree-node="${folderId}"] [data-tree-node="${b}"]`)).toBeVisible()
  })

  test('сортировка по названию: папки выше, выбор переживает перезагрузку, порядок руками выключен', async ({ page }) => {
    const late = await insert(`${PREFIX} 10`, 9301)
    const early = await insert(`${PREFIX} 2`, 9302)
    await page.goto('/dashboard/knowledge')
    await page.locator('[data-kb-sort]').selectOption('title')
    const roots = () => page.locator('.tree > ul > li').evaluateAll((els) => els.map((e) => e.getAttribute('data-tree-node')))
    const order = async () => (await roots()).filter((id) => [folderId, early, late].includes(id!))
    await expect.poll(order).toEqual([folderId, early, late])
    await expect.poll(async () => (await pool.query("select value from site_settings where key = 'kb_sort'")).rows[0]?.value).toBe('title')
    await page.reload()
    await expect(page.locator('[data-kb-sort]')).toHaveValue('title')
    await expect.poll(order).toEqual([folderId, early, late])

    // Край строки в этом режиме тоже «внутрь», пунктов «Выше» и «Ниже» нет.
    await row(page, early).getByRole('button', { name: /^Меню «/ }).click()
    await expect(page.getByRole('menuitem', { name: 'Переместить в…' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Выше' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await row(page, late).dragTo(row(page, early), { targetPosition: { x: 60, y: 3 } })
    await expect.poll(async () => (await one(late)).parent_id).toBe(early)
    await page.locator('[data-kb-sort]').selectOption('manual')
  })

  test('удаление папки предупреждает, сколько внутри', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${folderId}`)
    await page.locator('[data-page-delete]').click()
    await expect(page.locator('dialog[open]')).toContainText('Внутри 2 страницы')
    await page.locator('[data-confirm-delete]').click()
    await page.waitForURL(/\/dashboard\/knowledge$/)
    expect((await pool.query('select 1 from pages where id = any($1)', [[folderId, childId]])).rowCount).toBe(0)
  })
})

test.describe('папки на телефоне', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('шторка: фильтр и меню узла, без горизонтальной прокрутки, строки не перетаскиваются', async ({ page }) => {
    const id = await insert(`${PREFIX} телефон с очень длинным названием, которое не помещается в строку`, 9401, 'folder')
    await page.goto(`/dashboard/knowledge/${id}`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await page.getByRole('button', { name: 'Показать страницы' }).click()
    await expect(row(page, id)).toHaveAttribute('draggable', 'false')
    await row(page, id).getByRole('button', { name: /^Меню «/ }).click()
    await expect(page.getByRole('menuitem', { name: 'Переместить в…' })).toBeVisible()
    await pool.query('delete from pages where id = $1', [id])
  })
})
