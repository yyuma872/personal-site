import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { almatyDay, lastDays } from '../../src/lib/dashboard/clicks'
import { E2E_PASSWORD, E2E_USERS, OWNER_SESSION, OWNER_STATE, ipFor, type OwnerState } from './support/env'

// Кабинет (задача 4): оболочка, главная панель, режим «Изменить блоки». Сессию владельца даёт проект setup.
// Порядок блоков один на владельца, поэтому всё, что его читает или меняет, идёт только в десктопном проекте.
test.use({ storageState: OWNER_SESSION })

const DEFAULT = ['orderClicks', 'botStatus', 'quickUpload', 'recentDocs', 'recentNotes']
const pool = new Pool({ connectionString: TEST_DATABASE_URL })


const order = (page: Page) => page.locator('[data-dash-grid] > [data-widget]').evaluateAll((els) => els.map((e) => e.getAttribute('data-widget')))
const editOrder = (page: Page) => page.locator('[data-editing] li[data-widget]').evaluateAll((els) => els.map((e) => e.getAttribute('data-widget')))

test.describe('главная панель', () => {
  // Один владелец и один порядок блоков: тесты идут по очереди в одном воркере.
  test.describe.configure({ mode: 'serial' })
  test.skip(({ isMobile }) => isMobile, 'порядок блоков общий: только десктопный проект')

  test.afterAll(async () => {
    if (!pool.ended) await pool.end()
  })

  test.beforeEach(async () => {
    await pool.query('delete from dashboard_layout')
    await pool.query('delete from order_clicks')
    const days = lastDays(almatyDay(new Date()), 60)
    const at = (back: number) => days[59 - back]
    for (const [back, count] of [[0, 5], [1, 3], [10, 4], [40, 6]] as const) {
      await pool.query('insert into order_clicks(day, count) values ($1, $2)', [at(back), count])
    }
  })

  test('оболочка и пять блоков по умолчанию, пустые состояния', async ({ page }) => {
    await page.goto('/dashboard')
    const nav = page.getByRole('navigation', { name: 'Разделы' })
    for (const name of ['Главная', 'Документы', 'База знаний', 'Портфолио']) await expect(nav.getByRole('link', { name })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Главная' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('link', { name: 'Настройки' })).toHaveAttribute('href', '/dashboard/settings')
    expect(await order(page)).toEqual(DEFAULT)

    await expect(page.locator('[data-widget="recentNotes"]')).toContainText('Заметок пока нет')
    await expect(page.locator('[data-widget="recentNotes"]')).toContainText('Появятся в этапе базы знаний')
    await expect(page.locator('[data-widget="botStatus"]')).toContainText('Статус появится в этапе бота')
    // Содержимое этих двух блоков (настоящие документы) проверяет documents.spec.ts: он идёт параллельно и меняет таблицу.
    await expect(page.locator('[data-widget="recentDocs"]').getByRole('link', { name: 'Все документы' })).toHaveAttribute('href', '/dashboard/documents')
    await expect(page.locator('[data-widget="quickUpload"] [data-quick-upload]')).toBeVisible()
  })

  test('виджет кликов: данные из order_clicks за 7 и 30 дней, пустые дни нулями', async ({ page }) => {
    await page.goto('/dashboard')
    const w = page.locator('[data-widget="orderClicks"]')
    await expect(w.locator('[data-clicks-total]')).toHaveText('8')
    await expect(w.locator('[data-bar]')).toHaveCount(7)
    await expect(w).toContainText('+100%')
    await w.getByRole('button', { name: '30 дней' }).click()
    await expect(w.locator('[data-clicks-total]')).toHaveText('12')
    await expect(w.locator('[data-bar]')).toHaveCount(30)
    await expect(w.getByRole('img')).toHaveAccessibleName('Клики за 30 дней: всего 12, больше всего 5 в день')
  })

  test('перестановка с клавиатуры сохраняется после перезагрузки', async ({ page }) => {
    await page.goto('/dashboard')
    await page.locator('[data-edit-layout]').click()
    expect(await editOrder(page)).toEqual(DEFAULT)
    await page.locator('li[data-widget="orderClicks"] [data-drag-handle]').press('Alt+ArrowDown')
    await expect.poll(() => editOrder(page)).toEqual(['botStatus', 'orderClicks', 'quickUpload', 'recentDocs', 'recentNotes'])
    await page.locator('[data-edit-layout]').click()
    await expect(page.locator('[data-edit-layout]')).toHaveText('Изменить блоки')
    await page.reload()
    expect(await order(page)).toEqual(['botStatus', 'orderClicks', 'quickUpload', 'recentDocs', 'recentNotes'])
  })

  test('перетаскивание мышью за ручку меняет порядок', async ({ page }) => {
    await page.goto('/dashboard')
    await page.locator('[data-edit-layout]').click()
    const from = await page.locator('li[data-widget="recentNotes"] [data-drag-handle]').boundingBox()
    const to = await page.locator('li[data-widget="botStatus"]').boundingBox()
    await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2)
    await page.mouse.down()
    await page.mouse.move(from!.x + 4, to!.y + 4, { steps: 20 })
    await page.mouse.up()
    await expect.poll(() => editOrder(page)).toEqual(['orderClicks', 'recentNotes', 'botStatus', 'quickUpload', 'recentDocs'])
    await page.locator('[data-edit-layout]').click()
    await page.reload()
    expect((await order(page)).slice(0, 3)).toEqual(['orderClicks', 'recentNotes', 'botStatus'])
  })

  test('«Добавить блок» возвращает убранный виджет и сохраняется', async ({ page }) => {
    await page.goto('/dashboard')
    await page.locator('[data-edit-layout]').click()
    await page.getByRole('button', { name: 'Убрать «Последние заметки»' }).click()
    expect(await editOrder(page)).toEqual(DEFAULT.slice(0, 4))
    await page.locator('[data-widget-add]').click()
    await page.locator('[data-widget-type="recentNotes"]').click()
    expect(await editOrder(page)).toEqual(DEFAULT)
    await page.locator('[data-widget-add]').click()
    await expect(page.locator('[data-widget-picker]')).toContainText('Все блоки уже на панели')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Убрать «Бот в Telegram»' }).click()
    await page.locator('[data-edit-layout]').click()
    await page.reload()
    expect(await order(page)).toEqual(['orderClicks', 'quickUpload', 'recentDocs', 'recentNotes'])
  })
})

test('разделы без страницы показывают «Скоро» внутри оболочки, а не 404', async ({ page }) => {
  // «Портфолио» стало настоящим разделом в задаче 7: его проверяет portfolio-admin.spec.ts.
  for (const path of ['knowledge']) {
    const res = await page.goto(`/dashboard/${path}`)
    expect(res?.status()).toBe(200)
    await expect(page.getByText('Скоро', { exact: true })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Разделы' })).toBeVisible()
  }
})

test('мобильная вёрстка: вкладки внизу, без горизонтальной прокрутки', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-390')
  await page.goto('/dashboard')
  const bar = await page.locator('[data-shell-sidebar]').boundingBox()
  expect(bar!.y).toBeGreaterThan(400)
  await expect(page.locator('[data-shell-sidebar] a:visible')).toHaveCount(5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test.describe('настройки', () => {
  // Выход закрывает серверную сессию, поэтому отдельный вход, а не общий storageState.
  test.use({ storageState: { cookies: [], origins: [] } })

  test('переключатель темы и выход ведёт на вход', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-1440')
    await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': ipFor(info) })
    await page.goto('/dashboard/login')
    await page.getByLabel('Почта').fill(E2E_USERS.owner)
    await page.getByLabel('Пароль', { exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('button', { name: 'Войти' }).click()
    // Код TOTP одноразовый и им пользуется auth.spec: здесь вход резервным кодом (по одному на тест: 0 и 1 заняты auth.spec).
    const { backupCodes } = JSON.parse(readFileSync(OWNER_STATE, 'utf8')) as OwnerState
    await page.getByRole('button', { name: 'Ввести резервный код' }).click()
    await page.getByLabel('Код', { exact: true }).fill(backupCodes[2])
    await page.locator('[data-step="totp"]').getByRole('button', { name: 'Войти' }).click()
    await page.waitForURL('/dashboard')

    await page.getByRole('link', { name: 'Настройки' }).click()
    await page.waitForURL('/dashboard/settings')
    await page.getByRole('button', { name: 'Светлая' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.getByRole('button', { name: 'Тёмная' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.getByRole('button', { name: 'Выйти' }).click()
    await page.waitForURL('**/dashboard/login')
  })
})
