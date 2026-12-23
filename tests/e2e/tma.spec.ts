import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { Pool } from 'pg'
import sharp from 'sharp'
import { TEST_DATABASE_URL } from '../setup/db'
import { E2E_TG_OWNER_ID, ipFor } from './support/env'
import { DARK, LIGHT, installTma } from './support/tma-mock'

// Mini App владельца (/tma), этап 2d, задача 3. Мок Telegram.WebApp: tests/e2e/support/tma-mock.ts.
const pool = new Pool({ connectionString: TEST_DATABASE_URL })
test.afterAll(async () => {
  if (!pool.ended) await pool.end()
})

// Консоль и ошибки страницы: на /tma их быть не должно, в том числе нарушений CSP.
function watch(page: Page) {
  const problems: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text())
  })
  page.on('pageerror', (e) => problems.push(e.message))
  return problems
}

// Свой IP на тест: лимит запросов Mini App считается по IP.
const open = async (page: Page, info: TestInfo, opts?: Parameters<typeof installTma>[1]) => {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': ipFor(info) })
  await installTma(page, opts)
  await page.goto('/tma')
  await expect(page.getByRole('tab', { name: 'Заметка' })).toBeVisible()
}
const tag = (info: TestInfo) => `${info.project.name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
const mainState = (page: Page) => page.evaluate(() => window.__tg.main)

test('вне Telegram: «Откройте из Telegram», консоль чистая', async ({ page }) => {
  const problems = watch(page)
  await page.route('https://telegram.org/js/**', (r) => r.fulfill({ contentType: 'application/javascript', body: '' }))
  const res = await page.goto('/tma')
  await expect(page.getByRole('heading', { name: 'Откройте из Telegram' })).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(0)
  expect(problems).toEqual([])
  expect(res?.headers()['content-security-policy']).toContain('https://telegram.org')
})

test('CSP /tma: telegram.org и frame-ancestors Telegram, остальной сайт без них', async ({ page, request }) => {
  const res = await page.request.get('/tma')
  const csp = res.headers()['content-security-policy']
  expect(csp).toContain("script-src 'self' 'unsafe-inline' https://telegram.org")
  expect(csp).toContain('frame-ancestors https://web.telegram.org https://*.telegram.org')
  const site = (await request.get('/ru')).headers()['content-security-policy']
  expect(site).not.toContain('telegram.org')
  expect(site).toContain("frame-ancestors 'none'")
  // /tma не уходит под локали сайта и не требует входа в кабинет
  expect((await page.request.get('/tma', { maxRedirects: 0 })).status()).toBe(200)
})

test('SDK: ready и expand вызваны, четыре вкладки, BackButton на вкладках', async ({ page }, info) => {
  const problems = watch(page)
  await open(page, info)
  expect(await page.evaluate(() => [window.__tg.ready, window.__tg.expand])).toEqual([1, 1])
  await expect(page.getByRole('tab')).toHaveText([/Заметка/, /Загрузка/, /Лента/, /Музыка/])
  expect(await page.evaluate(() => window.__tg.back.visible)).toBe(false)

  await page.getByRole('tab', { name: 'Загрузка' }).click()
  await expect(page.getByRole('heading', { name: /Фото и файлы/ })).toBeVisible()
  expect(await page.evaluate(() => window.__tg.back.visible)).toBe(true)
  expect((await mainState(page)).visible).toBe(false)

  await page.evaluate(() => window.__tgClickBack())
  await expect(page.getByRole('heading', { name: /Быстрая заметка/ })).toBeVisible()
  expect((await mainState(page)).visible).toBe(true)
  expect(problems).toEqual([])
})

test('заметка: пустая — MainButton неактивна; сохранение через MainButton кладёт текст во «Входящие»', async ({ page }, info) => {
  await open(page, info)
  await expect.poll(() => mainState(page)).toMatchObject({ text: 'Сохранить', visible: true, active: false })
  await page.evaluate(() => window.__tgClickMain())
  await expect(page.getByText('Сохранено во «Входящие»')).toHaveCount(0)

  await page.getByLabel('Текст заметки').fill('   ')
  expect((await mainState(page)).active).toBe(false)

  const text = `Заметка из Mini App ${tag(info)}`
  await page.getByLabel('Текст заметки').fill(text)
  await page.getByRole('button', { name: '#идея' }).click()
  await expect.poll(() => mainState(page)).toMatchObject({ active: true })
  await page.evaluate(() => window.__tgClickMain())

  await expect(page.getByRole('status')).toHaveText('Сохранено во «Входящие»')
  await expect(page.getByLabel('Текст заметки')).toHaveValue('')
  await expect(page.getByRole('list', { name: 'Сохранено сейчас' })).toContainText(text)
  await expect.poll(() => mainState(page)).toMatchObject({ active: false })
  const { rows } = await pool.query(`select plain from pages where title = 'Входящие' and plain like $1`, [`%${text}%`])
  expect(rows).toHaveLength(1)
  expect(rows[0].plain).toContain('#идея')
})

test('загрузка фото: полоса прогресса, потом «Готово»; PDF отклоняется текстом сервера', async ({ page }, info) => {
  const problems = watch(page)
  await open(page, info)
  await page.getByRole('tab', { name: 'Загрузка' }).click()

  // Держим запрос, чтобы полоса была видна, пока файл «в пути».
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/api/tma/files', async (route) => {
    await held
    await route.continue()
  })
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#c8ff2e' } }).png().toBuffer()
  await page.getByLabel('Выбрать фото').setInputFiles({ name: 'камера.png', mimeType: 'image/png', buffer: png })
  const bar = page.getByRole('progressbar', { name: 'Загрузка камера.png' })
  await expect(bar).toBeVisible()
  release()
  await expect(bar).toHaveCount(0)
  await expect(page.getByText('Готово')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Загружено' })).toBeVisible()

  await page.getByLabel('Выбрать файлы').setInputFiles({ name: 'договор.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') })
  await expect(page.getByText('Документы загружайте через кабинет')).toBeVisible()
  expect(problems.filter((p) => !p.includes('415'))).toEqual([])
})

test('лента: уведомления, значок непрочитанных, «Прочитать все»', async ({ page }, info) => {
  const t = tag(info)
  const a = `Сводка A ${t}`
  const b = `Сводка B ${t}`
  await pool.query(`insert into notifications (kind, text) values ('daily', $1), ('daily', $2)`, [a, b])
  await open(page, info)
  await page.getByRole('tab', { name: /Лента/ }).click()
  await expect(page.getByText(a)).toBeVisible()
  await expect(page.getByText(b)).toBeVisible()
  await expect(page.getByRole('tab', { name: /Лента/ }).locator('.badge')).toBeVisible()

  await page.getByText(a).click()
  await expect.poll(async () => (await pool.query(`select read_at from notifications where text = $1`, [a])).rows[0].read_at).not.toBeNull()
  await page.getByRole('button', { name: 'Прочитать все' }).click()
  await expect(page.getByRole('button', { name: 'Прочитать все' })).toBeDisabled()
  await expect(page.getByRole('tab', { name: /Лента/ }).locator('.badge')).toHaveCount(0)
  await expect.poll(async () => (await pool.query(`select read_at from notifications where text = $1`, [b])).rows[0].read_at).not.toBeNull()
})

test('тема: цвета из themeParams, смена по themeChanged', async ({ page }, info) => {
  await open(page, info, { scheme: 'dark' })
  const bg = () => page.locator('.tg-app').evaluate((el) => getComputedStyle(el).backgroundColor)
  const accent = () => page.locator('.tg-h1 .hl').first().evaluate((el) => getComputedStyle(el).color)
  expect(await bg()).toBe('rgb(0, 0, 0)')
  expect(await accent()).toBe('rgb(200, 255, 46)') // фирменный лайм, не синий Telegram
  expect(await page.locator('html').getAttribute('data-theme')).toBe('dark')
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--tg-theme-button-color'))).toBe(DARK.button_color)

  await page.evaluate((p) => window.__tgTheme(p, 'light'), LIGHT)
  await expect.poll(bg).toBe('rgb(255, 255, 255)')
  expect(await accent()).toBe('rgb(72, 100, 0)') // тёмный лайм в светлой теме
  expect(await page.locator('html').getAttribute('data-theme')).toBe('light')
})

test('чужой пользователь: «Нет доступа» вместо данных', async ({ page }, info) => {
  await open(page, info, { userId: E2E_TG_OWNER_ID + 1 })
  await page.getByLabel('Текст заметки').fill('чужая заметка')
  await page.evaluate(() => window.__tgClickMain())
  await expect(page.locator('p.alert')).toHaveText('Нет доступа')
  await page.getByRole('tab', { name: /Лента/ }).click()
  await expect(page.locator('p.alert')).toHaveText('Нет доступа')
})
