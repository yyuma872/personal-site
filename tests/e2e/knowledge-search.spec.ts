import { expect, request as pwRequest, test, type Page } from '@playwright/test'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { E2E_BASE_URL, OWNER_SESSION } from './support/env'

// Поиск, экспорт, виджет, меню страницы и иконка (этап 2c, задача 3). Страницы общие на владельца: тесты по очереди, только десктоп.
test.use({ storageState: OWNER_SESSION })

const pool = new Pool({ connectionString: TEST_DATABASE_URL })
const PREFIX = 'Поиск E2E'
const item = (text: string) => ({ id: text, type: 'checkListItem', props: { checked: false }, content: [{ type: 'text', text, styles: {} }], children: [] })
const CONTENT = [
  { id: 'h', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Запуск сайта', styles: {} }], children: [] },
  item('Проверить домен перед запуском'),
  item('Включить аналитику запуска'),
  { id: 'p', type: 'paragraph', content: [{ type: 'text', text: 'Запуск в пятницу, запуск без спешки', styles: {} }], children: [] },
]

async function insert(title: string, o: { content?: unknown[]; plain?: string; position?: number; parentId?: string } = {}): Promise<string> {
  const { rows } = await pool.query(
    'insert into pages (title, content, plain, position, parent_id) values ($1, $2::jsonb, $3, $4, $5) returning id',
    [title, JSON.stringify(o.content ?? []), o.plain ?? '', o.position ?? 9000, o.parentId ?? null],
  )
  return rows[0].id
}
const status = (page: Page) => page.locator('[data-save-status]')
const treeNode = (page: Page, id: string) => page.locator(`[data-tree-node="${id}"] > .t-row`)

test.describe('поиск, экспорт, меню страницы', () => {
  test.describe.configure({ mode: 'serial' })
  test.skip(({ isMobile }) => isMobile, 'общие страницы: изменения только в десктопном проекте')
  let docId = ''

  test.beforeAll(async () => {
    await pool.query('delete from pages where title like $1', [`${PREFIX}%`])
    docId = await insert(`${PREFIX}: Чек-лист запуска`, { content: CONTENT, plain: 'Запуск сайта Проверить домен перед запуском Включить аналитику запуска Запуск в пятницу, запуск без спешки' })
  })
  test.afterAll(async () => {
    await pool.query('delete from pages where title like $1', [`${PREFIX}%`])
    await pool.end()
  })

  test('Ctrl+K, «запуск», Enter открывает страницу', async ({ page }) => {
    await page.goto('/dashboard/knowledge')
    const dialog = page.getByRole('dialog', { name: 'Поиск по базе знаний' })
    // До гидрации слушателя ещё нет: повторяем нажатие, пока диалог не откроется.
    await expect(async () => {
      await page.keyboard.press('Control+k')
      await expect(dialog).toBeVisible({ timeout: 500 })
    }).toPass()
    await expect(dialog.getByRole('option').first()).toBeVisible() // недавние при пустом запросе
    await page.keyboard.type('запуск')
    await expect(dialog.getByRole('option').first()).toContainText('Чек-лист запуска')
    await expect(dialog.locator('mark').first()).toBeVisible()
    await expect(dialog.locator('[data-search-hit]').first()).not.toContainText('⟦')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/dashboard/knowledge/${docId}$`))
    await expect(dialog).toBeHidden()
    await expect(page.getByLabel('Название страницы')).toHaveValue(`${PREFIX}: Чек-лист запуска`)
  })

  test('Esc закрывает поиск, стрелки двигают выбор', async ({ page }) => {
    await page.goto('/dashboard/knowledge')
    const dialog = page.getByRole('dialog', { name: 'Поиск по базе знаний' })
    await expect(async () => {
      await page.getByRole('button', { name: 'Поиск', exact: true }).click()
      await expect(dialog).toBeVisible({ timeout: 500 })
    }).toPass()
    await page.keyboard.type('запуск')
    await expect(dialog.getByRole('option').first()).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowDown')
    const opts = dialog.getByRole('option')
    if ((await opts.count()) > 1) await expect(opts.nth(1)).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('экспорт отдаёт .md с заголовком и пунктами чек-листа', async ({ page }) => {
    const res = await page.request.get(`/api/kb/${docId}/markdown`)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain('text/markdown')
    const cd = res.headers()['content-disposition']
    expect(cd).toContain('attachment')
    expect(cd).toContain(`filename*=UTF-8''${encodeURIComponent('поиск-e2e-чек-лист-запуска.md')}`)
    const md = await res.text()
    expect(md).toContain(`# ${PREFIX}: Чек-лист запуска`)
    expect(md).toMatch(/[-*] \[ \] Проверить домен перед запуском/)
    expect(md).toMatch(/[-*] \[ \] Включить аналитику запуска/)
    expect((await page.request.get('/api/kb/00000000-0000-4000-8000-000000000000/markdown')).status()).toBe(404)
  })

  test('без входа экспорт даёт 401', async () => {
    const anon = await pwRequest.newContext({ baseURL: E2E_BASE_URL, storageState: { cookies: [], origins: [] } })
    expect((await anon.get(`/api/kb/${docId}/markdown`)).status()).toBe(401)
    await anon.dispose()
  })

  test('виджет «Последние заметки» показывает последнюю изменённую страницу', async ({ page }) => {
    await pool.query('update pages set updated_at = now() where id = $1', [docId])
    await page.goto('/dashboard')
    const first = page.locator('[data-widget="recentNotes"] [data-recent-notes] a').first()
    await expect(first).toContainText(`${PREFIX}: Чек-лист запуска`)
    await expect(first).toHaveAttribute('href', `/dashboard/knowledge/${docId}`)
  })

  test('иконка: выбор из 12 эмодзи, «Без иконки», сохраняется', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${docId}`)
    await page.getByRole('button', { name: 'Сменить иконку страницы' }).click()
    const picker = page.locator('[data-icon-picker]')
    await expect(picker.getByRole('menuitem', { name: /^Иконка / })).toHaveCount(12)
    await picker.getByRole('menuitem', { name: 'Иконка 🚀' }).click()
    await expect(status(page)).toHaveAttribute('data-state', 'saved', { timeout: 5000 })
    await expect(treeNode(page, docId)).toContainText('🚀')
    await page.reload()
    await expect(page.locator('[data-page-icon]')).toContainText('🚀')
    await page.getByRole('button', { name: 'Сменить иконку страницы' }).click()
    await page.getByRole('menuitem', { name: 'Без иконки' }).click()
    await expect(status(page)).toHaveAttribute('data-state', 'saved', { timeout: 5000 })
    const { rows } = await pool.query('select icon from pages where id = $1', [docId])
    expect(rows[0].icon).toBeNull()
  })

  test('меню страницы: «Выше» и «Переместить в…»', async ({ page }) => {
    const a = await insert(`${PREFIX} перенос A`, { position: 9101 })
    const b = await insert(`${PREFIX} перенос B`, { position: 9102 })
    await page.goto(`/dashboard/knowledge/${a}`)
    const pos = async (id: string) => Number((await pool.query('select position from pages where id = $1', [id])).rows[0].position)

    await treeNode(page, b).hover()
    await treeNode(page, b).getByRole('button', { name: /^Меню страницы/ }).click()
    await page.getByRole('menuitem', { name: 'Выше' }).click()
    await expect.poll(async () => (await pos(b)) < (await pos(a))).toBe(true)

    await treeNode(page, b).hover()
    await treeNode(page, b).getByRole('button', { name: /^Меню страницы/ }).click()
    await page.getByRole('menuitem', { name: 'Переместить в…' }).click()
    const dialog = page.locator('[data-move-dialog]')
    await expect(dialog.locator(`[data-move-target="${b}"]`)).toHaveCount(0)
    await dialog.locator(`[data-move-target="${a}"]`).click()
    await expect(page.locator(`[data-tree-node="${a}"] [data-tree-node="${b}"]`)).toBeVisible()
    expect((await pool.query('select parent_id from pages where id = $1', [b])).rows[0].parent_id).toBe(a)

    await treeNode(page, b).hover()
    await treeNode(page, b).getByRole('button', { name: /^Меню страницы/ }).click()
    await page.getByRole('menuitem', { name: 'Переместить в…' }).click()
    await page.locator('[data-move-target="root"]').click()
    await expect.poll(async () => (await pool.query('select parent_id from pages where id = $1', [b])).rows[0].parent_id).toBeNull()
  })

  test('несохранённое: закрытие вкладки просит подтверждение', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${docId}`)
    await expect(status(page)).toHaveAttribute('data-state', 'saved')
    const asked = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented })
    expect(await asked()).toBe(false)
    await page.getByLabel('Название страницы').fill(`${PREFIX}: Чек-лист запуска!`)
    expect(await asked()).toBe(true)
    await expect(status(page)).toHaveAttribute('data-state', 'saved', { timeout: 5000 })
    expect(await asked()).toBe(false)
  })
})
