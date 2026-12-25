import { expect, test, type Page } from '@playwright/test'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { E2E_ON_URL, ipFor, OWNER_SESSION } from './support/env'

// Заявка с главной без подмены ответа → кабинет. Десктоп и телефон идут параллельно: имена уникальны, записи убираются.
// Приём заявок есть только на копии сайта с LEADS_STORE=on.
test.use({ storageState: OWNER_SESSION, baseURL: E2E_ON_URL })

const SHOTS = '.superpowers/sdd/2026-12-23-site-redesign/leads'
// Пул не закрываем: при fullyParallel воркер берёт тесты файла по одному и afterAll срабатывает между ними.
const pool = new Pool({ connectionString: TEST_DATABASE_URL, allowExitOnIdle: true })
const made: string[] = []

test.afterEach(async () => {
  if (made.length) await pool.query('delete from leads where name = any($1)', [made.splice(0)])
})

function collectProblems(page: Page) {
  const problems: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text())
  })
  page.on('pageerror', (e) => problems.push(e.message))
  return problems
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

test('без входа раздел уводит на вход', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const page = await ctx.newPage()
  await page.goto('/dashboard/leads')
  await expect(page).toHaveURL(/\/dashboard\/login/)
  await ctx.close()
})

test('заявка с главной появляется в кабинете: смена статуса и удаление с подтверждением', async ({ page }, info) => {
  const name = `Е2Е ${info.project.name} ${Date.now() % 100_000}`
  made.push(name)
  const problems = collectProblems(page)
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': ipFor(info) })

  await page.goto('/ru')
  await expect(page.locator('.lp')).toHaveAttribute('data-live', 'on', { timeout: 15_000 })
  await page.evaluate(() => document.querySelector('#form')!.scrollIntoView({ behavior: 'instant' }))
  await page.locator('#nm').fill(name)
  await page.locator('#ct').fill('@e2e_contact')
  await page.locator('#tx').fill('Нужен сайт для клиники.\nСрок: месяц.')
  await page.locator('#form .kind label', { hasText: /^Mini App$/ }).click()
  await page.locator('#ag').check()
  const response = page.waitForResponse('**/api/leads')
  await page.locator('#form button[type=submit]').click()
  expect((await response).status()).toBe(201)
  await expect(page.locator('[data-lead-done]')).toContainText('Заявка принята')

  await page.goto('/dashboard/leads')
  const nav = page.getByRole('navigation', { name: 'Разделы' })
  const link = nav.getByRole('link', { name: /^Заявки/ })
  await expect(link).toHaveAttribute('aria-current', 'page')
  await expect(link.locator('[data-new-leads]')).toHaveText(/^\d+$/)
  const row = page.locator(`[data-lead-row="${name}"]`)
  await expect(row).toContainText('Новая')
  await expect(row).toContainText('Mini App')
  await noOverflow(page)
  await page.screenshot({ path: `${SHOTS}/list-${info.project.name}.png` })

  await row.click()
  const dialog = page.getByRole('dialog', { name })
  await expect(dialog).toContainText('@e2e_contact')
  await expect(dialog).toContainText('Нужен сайт для клиники.')
  await expect(dialog).toContainText('2026-12-25')
  const status = dialog.getByRole('group', { name: 'Статус заявки' })
  await expect(status.getByRole('button', { name: 'Новая' })).toHaveAttribute('aria-pressed', 'true')
  await status.getByRole('button', { name: 'В работе' }).click()
  await expect(status.getByRole('button', { name: 'В работе' })).toHaveAttribute('aria-pressed', 'true')
  // Кнопки снова активны и докрашены: сохранение закончилось.
  await expect(status.getByRole('button', { name: 'Новая' })).toBeEnabled()
  await page.screenshot({ animations: 'disabled', path: `${SHOTS}/view-${info.project.name}.png` })
  await dialog.getByRole('button', { name: 'Закрыть' }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await expect(row).toContainText('В работе')

  // Тёмная тема кабинета и самый узкий телефон: шесть вкладок нижнего меню не обрезаются.
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(row).toBeVisible()
  await page.screenshot({ animations: 'disabled', path: `${SHOTS}/list-dark-${info.project.name}.png` })
  const viewport = page.viewportSize()!
  if (info.project.name.startsWith('mobile')) {
    await page.setViewportSize({ width: 320, height: 700 })
    await noOverflow(page)
    const clipped = await nav.locator('.l-short:visible').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.parentElement!.clientWidth).map((e) => e.textContent))
    expect(clipped).toEqual([])
    // Запас на разницу в отрисовке шрифта между машинами.
    const room = await nav.locator('.l-short:visible').evaluateAll((els) => Math.min(...els.map((e) => {
      const range = document.createRange()
      range.selectNodeContents(e)
      return e.parentElement!.clientWidth - range.getBoundingClientRect().width
    })))
    expect(room).toBeGreaterThanOrEqual(2)
    await page.screenshot({ path: `${SHOTS}/list-320.png` })
    await page.setViewportSize(viewport)
  }
  await page.emulateMedia({ colorScheme: 'light' })
  await page.reload()

  await row.click()
  await dialog.getByRole('button', { name: 'Удалить' }).click()
  const confirm = page.getByRole('dialog', { name: 'Удалить заявку?' })
  await confirm.getByRole('button', { name: 'Отмена' }).click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Удалить' }).click()
  await confirm.getByRole('button', { name: 'Удалить' }).click()
  await expect(row).toHaveCount(0)
  expect((await pool.query('select count(*)::int as n from leads where name = $1', [name])).rows[0].n).toBe(0)
  await noOverflow(page)
  expect(problems).toEqual([])
})
