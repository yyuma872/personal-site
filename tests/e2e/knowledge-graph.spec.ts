import { expect, test, type Page } from '@playwright/test'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { OWNER_SESSION } from './support/env'

// Ссылки между страницами и граф. Свои записи с названием по проекту, в конце убираются. Защищённая запись — в vault.spec.ts.
test.use({ storageState: OWNER_SESSION })
test.describe.configure({ mode: 'serial' })

const pool = new Pool({ connectionString: TEST_DATABASE_URL })
let prefix = ''
let folder = ''
let alpha = ''
let beta = ''
let gamma = ''

const clean = async () => {
  await pool.query('delete from pages where title like $1', [`${prefix}%`])
  await pool.query('delete from tags where name = $1', [prefix.toLowerCase()])
}
const link = (id: string) => JSON.stringify([{ type: 'paragraph', content: [{ type: 'link', href: `/dashboard/knowledge/${id}`, content: [{ type: 'text', text: 'ссылка', styles: {} }] }] }])
const insert = async (title: string, parent: string | null = null, kind = 'page', content = '[]'): Promise<string> =>
  (await pool.query('insert into pages (title, parent_id, kind, content) values ($1, $2, $3, $4) returning id', [`${prefix} ${title}`, parent, kind, content])).rows[0].id

test.beforeAll(async ({}, info) => {
  prefix = `Граф E2E ${info.project.name}`
  await clean()
  folder = await insert('папка', null, 'folder')
  alpha = await insert('альфа', folder)
  beta = await insert('бета')
  gamma = await insert('гамма', null, 'page', link(alpha))
  const tag = (await pool.query("insert into tags (name, color) values ($1, 'teal') returning id", [prefix.toLowerCase()])).rows[0].id
  await pool.query('insert into page_tags (page_id, tag_id) values ($1, $2)', [beta, tag])
})
test.afterAll(async () => {
  await clean()
  await pool.end()
})

// Ошибки консоли и нарушения CSP за тест.
let problems: string[] = []
test.beforeEach(async ({ page }) => {
  problems = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  await page.exposeFunction('__violation', (v: string) => problems.push(v))
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __violation: (v: string) => void }).__violation(`CSP ${e.violatedDirective} ${e.blockedURI}`)))
})
test.afterEach(() => expect(problems).toEqual([]))

const editor = (page: Page) => page.locator('.bn-editor')
const menu = (page: Page) => page.locator('.bn-suggestion-menu')
const saved = (page: Page) => expect(page.locator('[data-save-status]')).toHaveAttribute('data-state', 'saved', { timeout: 8000 })
const graph = (page: Page) => page.locator('[data-graph]')
const node = (page: Page, id: string) => page.locator(`[data-graph-node="${id}"]`)
const canvas = (page: Page) => graph(page).locator('canvas')
const settled = (page: Page) => expect(canvas(page)).toHaveAttribute('data-running', '0', { timeout: 20_000 })

test('«[[» и «@» вставляют ссылку, клик открывает страницу здесь же, внизу «Ссылаются сюда»', async ({ page, context }) => {
  await page.goto(`/dashboard/knowledge/${beta}`)
  await editor(page).click()
  await page.keyboard.type('Смотри [[')
  await expect(menu(page)).toBeVisible()
  await page.keyboard.type(`${prefix} аль`)
  await expect(menu(page).getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  const inserted = editor(page).locator(`a[href="/dashboard/knowledge/${alpha}"]`)
  await expect(inserted).toHaveText(`${prefix} альфа`)
  await expect(editor(page)).not.toContainText('[[')

  // Адрес почты меню не открывает, отдельное «@» — открывает.
  await page.keyboard.type('mail@example.kz ')
  await expect(menu(page)).toHaveCount(0)
  await page.keyboard.type('@')
  await expect(menu(page)).toBeVisible()
  await page.keyboard.type(`${prefix} гам`)
  await expect(menu(page).getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(editor(page).locator(`a[href="/dashboard/knowledge/${gamma}"]`)).toHaveText(`${prefix} гамма`)

  // Сразу по клику, не дожидаясь автосохранения: ссылка всё равно доезжает до «Ссылаются сюда».
  await inserted.click()
  await page.waitForURL(new RegExp(`${alpha}$`))
  expect(context.pages()).toHaveLength(1)
  const back = page.locator('[data-backlinks]')
  await expect(back.getByRole('link', { name: `${prefix} бета` })).toBeVisible()
  await expect(back.getByRole('link', { name: `${prefix} гамма` })).toBeVisible()
  await back.getByRole('link', { name: `${prefix} бета` }).click()
  await expect(editor(page)).toContainText('Смотри')
  await saved(page)
})

test('граф: вход из панели, переключатели связей, поиск, фильтр по тегу, открытие узла', async ({ page, isMobile }) => {
  await page.goto('/dashboard/knowledge')
  if (isMobile) await page.locator('[data-tree-toggle]').click()
  await page.locator('[data-graph-link]').click()
  await page.waitForURL(/\/knowledge\/graph$/)
  await expect(page.getByRole('heading', { name: 'Граф связей' })).toBeVisible()
  await settled(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  const list = graph(page).locator('[data-graph-list]')
  await list.locator('summary').click()
  for (const id of [folder, alpha, beta, gamma]) await expect(node(page, id)).toBeVisible()
  await expect(node(page, alpha)).toContainText('связей: 3') // папка, бета, гамма
  await list.locator('summary').click()

  const edges = async () => Number(await canvas(page).getAttribute('data-edges'))
  const before = await edges()
  for (const name of ['Ссылки', 'Вложенность', 'Теги']) await graph(page).getByRole('button', { name }).click()
  await expect.poll(edges).toBe(0)
  for (const name of ['Ссылки', 'Вложенность', 'Теги']) await graph(page).getByRole('button', { name }).click()
  await expect.poll(edges).toBeGreaterThanOrEqual(before > 4 ? 5 : before)

  await graph(page).getByLabel('Фильтр по тегу').selectOption({ label: prefix.toLowerCase() })
  await expect(canvas(page)).toHaveAttribute('data-nodes', '2') // бета и сам тег
  await graph(page).getByLabel('Фильтр по тегу').selectOption('')

  // Найденный узел выделен и стоит по центру холста: нажатие по центру открывает его.
  await graph(page).getByLabel('Найти узел').fill(`${prefix} альфа`)
  await expect(graph(page).locator('[data-graph-picked]')).toContainText(`${prefix} альфа`)
  await settled(page)
  if (isMobile) await canvas(page).tap()
  else await canvas(page).click()
  await page.waitForURL(new RegExp(`${alpha}$`))
})

test('касание выделяет, второе открывает; перетаскивание и колесо не открывают', async ({ page, isMobile }) => {
  await page.goto(`/dashboard/knowledge/graph?page=${beta}`)
  await settled(page)
  const picked = graph(page).locator('[data-graph-picked]')
  // Поиск ставит узел в центр холста.
  await graph(page).getByLabel('Найти узел').fill(`${prefix} гамма`)
  await settled(page)
  const box = (await canvas(page).boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  if (isMobile) {
    // Касание мимо узлов снимает выделение, вид не меняется: гамма остаётся в центре.
    await page.touchscreen.tap(box.x + 8, box.y + 8)
    await expect(picked).toHaveCount(0)
    await page.touchscreen.tap(cx, cy)
    await expect(picked).toContainText(`${prefix} гамма`)
    expect(page.url()).toContain('graph')
    await page.touchscreen.tap(cx, cy)
    await page.waitForURL(new RegExp(`${gamma}$`))
  } else {
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + 60, cy + 40, { steps: 5 })
    await page.mouse.up()
    await page.mouse.wheel(0, -300)
    await settled(page)
    expect(page.url()).toContain('graph')
  }
})

test('локальный граф: кнопка «Граф» на странице, глубина 1 и 2', async ({ page }) => {
  await page.goto(`/dashboard/knowledge/${gamma}`)
  await page.locator('[data-page-graph]').click()
  await page.waitForURL(new RegExp(`graph\\?page=${gamma}$`))
  await expect(page.getByRole('heading', { name: 'Связи страницы' })).toBeVisible()
  await graph(page).locator('[data-graph-list] summary').click()
  // гамма ссылается на альфу; после первого теста на гамму ссылается и бета.
  for (const id of [gamma, alpha, beta]) await expect(node(page, id)).toBeVisible()
  await expect(node(page, folder)).toHaveCount(0)
  await graph(page).getByRole('button', { name: 'И их соседи' }).click()
  await expect(node(page, folder)).toBeVisible()
  await node(page, folder).getByRole('link').click()
  await expect(page.locator('[data-folder]')).toBeVisible()
})

test('reduced motion: раскладка готова сразу', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/dashboard/knowledge/graph')
  await expect(canvas(page)).toHaveAttribute('data-running', '0', { timeout: 10_000 })
})
