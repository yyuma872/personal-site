import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { OWNER_SESSION } from './support/env'

// Сейф целиком: создание, запись, перезагрузка, вход, смена пароля. Главное: открытого текста нет ни в запросах, ни в БД, ни в хранилищах браузера.
test.use({ storageState: OWNER_SESSION, permissions: ['clipboard-read', 'clipboard-write'] })
test.describe.configure({ mode: 'serial' })

const pool = new Pool({ connectionString: TEST_DATABASE_URL })
const clean = async () => {
  await pool.query("delete from pages where kind = 'secret' or title like 'Сейф E2E%'")
  await pool.query('delete from vault')
}
test.beforeAll(clean)
test.afterAll(async () => {
  await clean()
  await pool.end()
})

const MASTER = 'зелёный чайник поёт в 6 утра'
const NEXT = 'синий трамвай едет на север'
const TITLE = 'ZKTITLE Банк'
const LOGIN = 'ZKLOGIN-ivan'
const SECRET = 'ZKVALUE-p@ss-7'
const NOTE = 'ZKNOTE контрольный вопрос'
const LATE = 'ZKLATE-правка перед блокировкой'
const canaries = [MASTER, NEXT, TITLE, 'ZKTITLE', 'ZKLOGIN', 'ZKVALUE', 'ZKNOTE', 'ZKLATE']
// Как строка могла бы выглядеть в запросе или дампе: сама, в URL, в JSON с \u, в base64 (три сдвига) и в hex.
const forms = (s: string) => {
  const b = Buffer.from(s)
  const shifted = [0, 1, 2].map((n) => Buffer.concat([Buffer.alloc(n), b]).toString('base64').slice(n ? 4 : 0, -4))
  const escaped = JSON.stringify(s).slice(1, -1).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return [...new Set([s, encodeURIComponent(s), escaped, b.toString('hex'), ...shifted])].filter((x) => x.length > 5)
}
const leaks = (hay: string, words: string[]) => words.filter((w) => forms(w).some((f) => hay.includes(f)))

// Всё, что уходит из браузера, и всё, что попадает в консоль.
function record(ctx: BrowserContext) {
  const out: string[] = []
  ctx.on('request', (r) => out.push(r.method(), r.url(), JSON.stringify(r.headers()), r.postDataBuffer()?.toString('utf8') ?? ''))
  ctx.on('console', (m) => out.push(`console ${m.text()}`))
  ctx.on('weberror', (e) => out.push(`error ${e.error().stack ?? e.error().message}`))
  return out
}
async function dump(): Promise<string> {
  const { rows } = await pool.query<{ t: string }>("select quote_ident(table_name) t from information_schema.tables where table_schema = 'public'")
  const parts = await Promise.all(rows.map(async ({ t }) => (await pool.query(`select x::text v from ${t} x`)).rows.map((r) => r.v).join('\n')))
  return parts.join('\n')
}
const browserState = (page: Page) =>
  page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, document.title, location.href, history.state, dbs, await caches.keys(), window.name])
  })
const inputs = (page: Page) => page.evaluate(() => [...document.querySelectorAll('input,textarea')].map((e) => (e as HTMLInputElement).value).join('\n') + document.documentElement.outerHTML)

const saved = (page: Page) => expect(page.locator('[data-save-status]')).toHaveAttribute('data-state', 'saved', { timeout: 8000 })
const unlock = async (page: Page, password: string) => {
  await page.getByLabel('Мастер-пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Открыть сейф' }).click()
}
const lastGroup = async (page: Page) => (await expect(page.locator('[data-recovery-code]')).toBeVisible(), await page.locator('[data-recovery-code] span').allTextContents()).at(-1)!
let id = ''
let code = ''

test('создать сейф и запись, перезагрузить, открыть; открытого текста нет нигде за пределами вкладки', async ({ page, context }) => {
  test.setTimeout(90_000)
  const out = record(context)
  await page.goto('/dashboard/knowledge')
  await page.getByRole('button', { name: 'Создать в корне' }).click()
  await page.getByRole('menuitem', { name: 'Защищённая запись' }).click()
  const dialog = page.locator('[data-vault-dialog]')
  await expect(dialog.locator('[data-vault-warning]')).toContainText('записи не вернуть')

  // Слабый и несовпадающий пароль не проходят.
  await dialog.getByLabel('Новый мастер-пароль').fill('123456789012')
  await dialog.getByRole('button', { name: 'Дальше' }).click()
  await expect(dialog.getByRole('alert').first()).toContainText('Легко подобрать')
  await dialog.getByLabel('Новый мастер-пароль').fill(MASTER)
  await dialog.getByLabel('Ещё раз').fill(MASTER + '!')
  await dialog.getByRole('button', { name: 'Дальше' }).click()
  await expect(dialog.getByText('Пароли не совпадают')).toBeVisible()
  await dialog.getByLabel('Ещё раз').fill(MASTER)
  await dialog.getByRole('button', { name: 'Дальше' }).click()

  // До ввода последней группы кода сейфа на сервере нет.
  await expect(dialog.locator('[data-recovery-code]')).toBeVisible()
  code = (await dialog.locator('[data-recovery-code] span').allTextContents()).join('-')
  expect(code).toMatch(/^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/)
  await dialog.getByLabel('Введите последнюю группу кода').fill('0000')
  await dialog.getByRole('button', { name: 'Код сохранён' }).click()
  await expect(dialog.getByText('Не совпадает')).toBeVisible()
  expect((await pool.query('select 1 from vault')).rowCount).toBe(0)
  await dialog.getByLabel('Введите последнюю группу кода').fill((await lastGroup(page)).toLowerCase())
  await dialog.getByRole('button', { name: 'Код сохранён' }).click()

  await page.waitForURL(/\/dashboard\/knowledge\/[0-9a-f-]{36}$/)
  id = page.url().split('/').pop()!
  await page.getByLabel('Название записи').fill(TITLE)
  await page.getByLabel('Значение «Логин»').fill(LOGIN)
  await page.getByLabel('Значение «Пароль»').fill(SECRET)
  await page.getByLabel('Заметки').fill(NOTE)
  await saved(page)
  const node = page.locator(`[data-tree-node="${id}"]`)
  await expect(node).toContainText(TITLE)
  await expect(page.locator('.kb-crumbs')).toContainText(TITLE)
  expect(leaks(await browserState(page), [...canaries, code])).toEqual([])

  // Скрыть: значения нет в DOM. Скопировать: в буфере оно.
  await page.getByRole('button', { name: 'Скрыть «Пароль»' }).click()
  expect(await inputs(page)).not.toContain(SECRET)
  await page.getByRole('button', { name: 'Скопировать «Пароль»' }).click()
  await expect(page.getByText('Скопировано')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SECRET)

  await page.reload()
  await expect(page.locator('[data-secret-locked]')).toBeVisible()
  await expect(node).toContainText('Защищённая запись')
  expect(leaks(await inputs(page), canaries)).toEqual([])
  await unlock(page, MASTER + '?')
  await expect(page.getByText('Пароль не подошёл')).toBeVisible()
  await unlock(page, MASTER)
  await expect(page.getByLabel('Название записи')).toHaveValue(TITLE)
  await expect(page.getByLabel('Значение «Логин»')).toHaveValue(LOGIN)
  await expect(page.getByLabel('Заметки')).toHaveValue(NOTE)
  await page.getByRole('button', { name: 'Показать «Пароль»' }).click()
  await expect(page.getByLabel('Значение «Пароль»')).toHaveValue(SECRET)

  // Блокировка с несохранённой правкой: с экрана всё исчезает, правка доезжает.
  await page.getByLabel('Заметки').fill(LATE)
  await page.locator('[data-vault-lock]').click()
  await expect(page.locator('[data-secret-locked]')).toBeVisible()
  expect(leaks(await inputs(page), canaries)).toEqual([])
  await expect.poll(async () => (await pool.query('select version from vault_items where page_id = $1', [id])).rows[0].version).toBeGreaterThan(2)
  await unlock(page, MASTER)
  await expect(page.getByLabel('Заметки')).toHaveValue(LATE)

  // Уход из раздела закрывает сейф; главная и другие страницы названия не знают.
  await page.getByRole('link', { name: 'Главная' }).first().click()
  await page.waitForURL(/\/dashboard$/)
  expect(leaks(await inputs(page), canaries)).toEqual([])
  await page.goBack()
  await expect(page.locator('[data-secret-locked]')).toBeVisible()

  // Сам детектор видит утечку в каждом виде.
  for (const as of [TITLE, encodeURIComponent(TITLE), Buffer.from(`{"title":"${TITLE}"}`).toString('base64'), Buffer.from(TITLE).toString('hex')]) expect(leaks(`x${as}x`, [TITLE])).toEqual([TITLE])
  const sent = out.join('\n')
  expect(sent).toContain('ciphertext') // запись действительно идёт через перехваченные запросы
  expect(leaks(sent, [...canaries, code, code.replaceAll('-', '')])).toEqual([])
  const db = await dump()
  expect(db).toContain(id)
  expect(leaks(db, [...canaries, code, code.replaceAll('-', '')])).toEqual([])
  const [row] = (await pool.query('select title, icon, cover, plain, content from pages where id = $1', [id])).rows
  expect(row).toEqual({ title: 'Защищённая запись', icon: null, cover: null, plain: '', content: [] })
})

test('запись не выходит через экспорт, поиск, главную и HTML страницы', async ({ page, request }) => {
  expect((await request.get(`/api/kb/${id}/markdown`)).status()).toBe(403)
  const html = await (await request.get(`/dashboard/knowledge/${id}`)).text()
  expect(leaks(html, canaries)).toEqual([])
  expect(html).not.toContain('ciphertext')
  await page.goto(`/dashboard/knowledge/${id}`)
  await expect(page.locator('[data-tag-row], [data-page-export], .bn-editor')).toHaveCount(0)
  await expect(page.locator(`[data-tree-node="${id}"]`).getByRole('button', { name: /^Создать внутри/ })).toHaveCount(0)
  await expect(page.getByLabel('Мастер-пароль', { exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Поиск', exact: true }).click()
  await page.keyboard.type('Защищённая')
  await expect(page.locator('[data-search]')).toContainText('Ничего не нашлось')
})

test('настоящее название не попадает в граф, меню «[[» и «Ссылаются сюда», пока сейф открыт', async ({ page, context }) => {
  const link = JSON.stringify([{ type: 'paragraph', content: [{ type: 'link', href: `/dashboard/knowledge/${id}`, content: [{ type: 'text', text: 'в сейф', styles: {} }] }] }])
  const add = async (content: string) => (await pool.query("insert into pages (title, content) values ('Сейф E2E заметка', $1) returning id", [content])).rows[0].id as string
  const note = await add(link)
  const out = record(context)

  await page.goto(`/dashboard/knowledge/${id}`)
  await unlock(page, MASTER)
  await expect(page.getByLabel('Название записи')).toHaveValue(TITLE)

  // Переходы внутри раздела сейф не закрывают: в дереве название настоящее, в графе — нет.
  await page.locator('[data-graph-link]').click()
  const graph = page.locator('[data-graph]')
  await graph.locator('[data-graph-list] summary').click()
  await expect(graph.locator(`[data-graph-node="${id}"]`)).toContainText('Защищённая запись')
  await expect(page.locator(`[data-tree-node="${id}"]`)).toContainText(TITLE)
  await graph.getByLabel('Найти узел').fill('Защищённая')
  await expect(graph.locator('[data-graph-picked]')).toContainText('Защищённая запись')
  expect(leaks(await graph.innerHTML(), canaries)).toEqual([])

  await page.locator(`[data-tree-node="${note}"]`).getByRole('link').click()
  await page.locator('.bn-editor').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' [[')
  const menu = page.locator('.bn-suggestion-menu')
  await expect(menu).toContainText('В корне')
  await expect(menu).not.toContainText(TITLE)
  await expect(menu).not.toContainText('Защищённая запись')
  await page.keyboard.type('ZKTITLE')
  await expect(menu).not.toContainText('Банк')
  await expect(page.locator(`[data-tree-node="${id}"]`)).toContainText(TITLE) // сейф всё ещё открыт
  await page.keyboard.press('Escape')

  // На запись ссылаются, но у неё самой «Ссылаются сюда» нет, и в чужих списках её не бывает.
  await page.locator(`[data-tree-node="${id}"]`).getByRole('link').click()
  await expect(page.getByLabel('Название записи')).toHaveValue(TITLE)
  await expect(page.locator('[data-backlinks]')).toHaveCount(0)
  expect(leaks(out.join('\n'), ['ZKTITLE Банк'])).toEqual([])
})

test('пять минут без действий закрывают сейф', async ({ page }) => {
  await page.clock.install()
  await page.goto(`/dashboard/knowledge/${id}`)
  await unlock(page, MASTER)
  await expect(page.getByLabel('Название записи')).toHaveValue(TITLE)
  await page.getByRole('button', { name: 'Скопировать «Пароль»' }).click()
  await expect(page.getByText('Скопировано')).toBeVisible()
  await page.clock.runFor(29_000)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SECRET)
  await page.clock.runFor(2_000)
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('')
  await page.clock.runFor(4 * 60_000)
  await expect(page.getByLabel('Название записи')).toBeVisible()
  await page.keyboard.press('Shift')
  await page.clock.runFor(4 * 60_000)
  await expect(page.getByLabel('Название записи')).toBeVisible()
  await page.clock.runFor(61_000)
  await expect(page.locator('[data-secret-locked]')).toBeVisible()
  expect(leaks(await inputs(page), canaries)).toEqual([])
})

test('кнопка «Заблокировать» закрывает сейф и в другой вкладке', async ({ page, context }) => {
  const other = await context.newPage()
  for (const p of [page, other]) {
    await p.goto(`/dashboard/knowledge/${id}`)
    await unlock(p, MASTER)
    await expect(p.getByLabel('Название записи')).toHaveValue(TITLE)
  }
  await page.locator('[data-vault-lock]').click()
  await expect(other.locator('[data-secret-locked]')).toBeVisible()
})

test('подменённый шифротекст не открывается и не затирается', async ({ page }) => {
  const twin = (await pool.query("insert into pages (title, kind, position) values ('Защищённая запись', 'secret', 9900) returning id")).rows[0].id
  await pool.query('insert into vault_items (page_id, ciphertext, iv) select $1, ciphertext, iv from vault_items where page_id = $2', [twin, id])
  await page.goto(`/dashboard/knowledge/${twin}`)
  await unlock(page, MASTER)
  await expect(page.locator('[data-secret-failed="corrupt"]')).toBeVisible()
  await expect(page.locator(`[data-tree-node="${id}"]`)).toContainText(TITLE)
  await expect(page.locator(`[data-tree-node="${twin}"]`)).toContainText('Защищённая запись')
  expect((await pool.query('select version from vault_items where page_id = $1', [twin])).rows[0].version).toBe(1)
  await pool.query('delete from pages where id = $1', [twin])
})

test('забытый пароль: код восстановления, новый пароль, старые больше не подходят', async ({ page }) => {
  await page.goto(`/dashboard/knowledge/${id}`)
  await page.getByRole('button', { name: 'Забыли пароль?' }).click()
  await page.getByLabel('Код восстановления', { exact: true }).fill(code.toLowerCase().replaceAll('-', ' '))
  await page.getByLabel('Новый мастер-пароль').fill(NEXT)
  await page.getByLabel('Ещё раз').fill(NEXT)
  await page.getByRole('button', { name: 'Сменить пароль' }).click()
  await page.getByLabel('Введите последнюю группу кода').fill(await lastGroup(page))
  await page.getByRole('button', { name: 'Код сохранён' }).click()
  await expect(page.getByLabel('Название записи')).toHaveValue(TITLE)
  await page.locator('[data-vault-lock]').click()
  await unlock(page, MASTER)
  await expect(page.getByText('Пароль не подошёл')).toBeVisible()
  await unlock(page, NEXT)
  await expect(page.getByLabel('Название записи')).toHaveValue(TITLE)
})

test.describe('телефон', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('поля, генератор и удаление поля помещаются на экран', async ({ page }) => {
    await page.goto(`/dashboard/knowledge/${id}`)
    await unlock(page, NEXT)
    await page.getByRole('group', { name: 'Добавить поле' }).getByRole('button', { name: 'Ключ API' }).click()
    await page.getByRole('button', { name: 'Действия с полем «Ключ API»' }).click()
    await page.getByRole('menuitem', { name: 'Придумать пароль' }).click()
    const value = await page.locator('[data-generator] output').textContent()
    expect(value).toHaveLength(20)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await page.getByRole('button', { name: 'Подставить' }).click()
    await expect(page.getByLabel('Значение «Ключ API»')).toHaveValue(value!)
    await saved(page)
    await page.getByRole('button', { name: 'Действия с полем «Ключ API»' }).click()
    await page.getByRole('menuitem', { name: 'Удалить поле' }).click()
    await page.getByRole('button', { name: 'Удалить', exact: true }).last().click()
    await expect(page.getByLabel('Значение «Ключ API»')).toHaveCount(0)
    await saved(page)
  })
})

test('удаление записи уносит шифротекст', async ({ page }) => {
  await page.goto(`/dashboard/knowledge/${id}`)
  await unlock(page, NEXT)
  await page.locator('[data-page-delete]').click()
  await page.locator('[data-confirm-delete]').click()
  await page.waitForURL(/\/dashboard\/knowledge$/)
  expect((await pool.query('select 1 from vault_items where page_id = $1', [id])).rowCount).toBe(0)
  await expect(page.locator(`[data-tree-node="${id}"]`)).toHaveCount(0)
})
