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

    // Страницы базы знаний общие для спеков: виджет показывает либо список, либо пустое состояние.
    await expect(page.locator('[data-widget="recentNotes"]').getByRole('link', { name: 'База знаний' }).first()).toHaveAttribute('href', '/dashboard/knowledge')
    // Сервер e2e запущен с тестовым токеном бота (Mini App /tma требует его): виджет не «выключен», а ждёт первого update.
    await expect(page.locator('[data-widget="botStatus"]')).toContainText(/Update ещё не приходил|Последний update/)
    await expect(page.locator('[data-widget="botStatus"]')).not.toContainText('Токен бота не задан')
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

test('база знаний открывается внутри оболочки и не заглушка', async ({ page }) => {
  // «Портфолио» и «База знаний» стали настоящими разделами: их проверяют portfolio-admin.spec.ts и knowledge.spec.ts.
  const res = await page.goto('/dashboard/knowledge')
  expect(res?.status()).toBe(200)
  await expect(page.getByText('Скоро', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Разделы' })).toBeVisible()
  await expect(page.locator('[data-page-tree]')).toBeAttached()
})
