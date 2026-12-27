import { readFileSync, rmSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { Secret, TOTP } from 'otpauth'
import { Pool } from 'pg'
import sharp from 'sharp'
import { TEST_DATABASE_URL } from '../setup/db'
import { codeAfter, E2E_MAIL_FILE, E2E_PASSWORD, E2E_USERS, OWNER_SESSION, OWNER_STATE, type OwnerState } from './support/env'

// Настройки: ссылка заказа, favicon, состояние, смена почты. Всё это общее для сайта, поэтому по очереди и последним проектом.
test.use({ storageState: OWNER_SESSION })
test.describe.configure({ mode: 'serial' })

const pool = new Pool({ connectionString: TEST_DATABASE_URL })
const restore = async () => {
  await pool.query(`update "user" set email = $1 where id = (select id from "user" where email = 'owner-new@e2e.test')`, [E2E_USERS.owner])
  await pool.query(`delete from site_settings where key = 'owner_email'`)
  await pool.query('delete from email_change')
}
test.afterAll(async () => {
  await restore()
  await pool.end()
})

const open = async (page: Page) => {
  await page.goto('/dashboard/settings')
  await page.waitForLoadState('networkidle')
}
const SITE = '/ru'

// Ссылка заказа видна сайту через форму: после отправки она открывается в новой вкладке.
async function opened(site: Page) {
  await site.goto(SITE)
  await expect(site.locator('.lp')).toHaveAttribute('data-live', 'on', { timeout: 15_000 })
  await site.locator('#nm').fill('Айдана')
  const popup = site.context().waitForEvent('page')
  await site.locator('#form button[type=submit]').click()
  const tab = await popup
  const url = tab.url()
  await tab.close()
  return url
}

test('ссылка заказа: другая ссылка и Telegram доходят до кнопок сайта, сброс возвращает прежнее', async ({ page, context }) => {
  // Наружу не ходим: и t.me, и своя форма отвечают заглушкой.
  for (const host of ['https://t.me/**', 'https://forms.example.test/**']) {
    await context.route(host, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }))
  }
  const site = await context.newPage()
  const initial = new URL(await opened(site))
  expect(initial.host).toBe('t.me')

  await open(page)
  const form = page.locator('[data-order-link]')
  await form.getByRole('button', { name: 'Другая ссылка' }).click()
  await form.getByLabel('Адрес формы').fill('http://forms.example.test')
  await form.getByRole('button', { name: 'Сохранить' }).click()
  await expect(form.getByRole('alert')).toContainText('https://')

  await form.getByLabel('Адрес формы').fill('https://forms.example.test/order')
  await form.getByRole('button', { name: 'Сохранить' }).click()
  await expect(form.getByRole('status')).toContainText('Сохранено')
  // Своя ссылка открывается как есть, строка под кнопкой не обещает Telegram, клик по-прежнему считается.
  const beacon = site.waitForResponse((r) => r.url().endsWith('/api/track/order'))
  expect(await opened(site)).toBe('https://forms.example.test/order')
  expect((await beacon).status()).toBe(204)
  await expect(site.locator('[data-lead-done]')).not.toContainText('Telegram')
  await site.goto(SITE)
  await expect(site.locator('#form .offnote')).toContainText('Откроется страница заказа по ссылке')

  await form.getByRole('button', { name: 'Telegram', exact: true }).click()
  await form.getByLabel('Username в Telegram').fill('https://t.me/e2e_orders')
  await form.getByRole('button', { name: 'Сохранить' }).click()
  await expect(form).toContainText('t.me/e2e_orders')
  expect(await opened(site)).toMatch(/^https:\/\/t\.me\/e2e_orders\?text=/)

  await form.getByRole('button', { name: 'Вернуть стандартную' }).click()
  await expect(form.getByRole('status')).toContainText('стандартная')
  expect(new URL(await opened(site)).pathname).toBe(initial.pathname)
})

test('favicon: лендинг получает новую иконку по версионному адресу, кабинет нет', async ({ page, context, request }) => {
  await open(page)
  const dashboardIcons = () => page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')))
  const before = await dashboardIcons()
  const png = await sharp({ create: { width: 200, height: 120, channels: 3, background: '#c33' } }).png().toBuffer()
  const form = page.locator('[data-favicon]')
  await form.locator('input[type=file]').setInputFiles({ name: 'icon.png', mimeType: 'image/png', buffer: png })
  await expect(form.getByRole('status')).toContainText('Сохранено')
  await expect(form.locator('img')).toHaveAttribute('src', /^\/media\/site\/[0-9a-f-]{36}-180\.png$/)

  const site = await context.newPage()
  for (const path of ['/ru', '/ru/resume']) {
    await site.goto(path)
    const icon = site.locator('link[rel="icon"]')
    await expect(icon, path).toHaveCount(1)
    await expect(icon).toHaveAttribute('href', /^\/media\/site\/[0-9a-f-]{36}-64\.png$/)
    await expect(site.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', /-180\.png$/)
    const res = await request.get((await icon.getAttribute('href'))!)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toBe('image/png')
  }
  await page.reload()
  expect(await dashboardIcons()).toEqual(before)

  await form.getByRole('button', { name: 'Вернуть стандартную' }).click()
  await expect(form.getByRole('status')).toContainText('стандартная')
  await site.goto('/ru')
  await expect(site.locator('link[rel="icon"]')).toHaveAttribute('href', /^\/icon/)
  await expect(site.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', /^\/apple-icon/)
})

test('состояние: строки проверок и обновление; на телефоне нет горизонтальной прокрутки', async ({ page }) => {
  await open(page)
  const state = page.locator('[data-server-state]')
  await expect(state.locator('[data-check="db"]')).toContainText('Отвечает')
  await expect(state.locator('[data-check="storage"]')).toContainText('Доступно')
  await expect(state.locator('[data-check="mail"]')).toContainText('Настроена')
  await expect(state.locator('[data-check="disk"] [role="meter"]')).toBeVisible()
  await state.getByRole('button', { name: 'Обновить' }).click()
  await expect(state.getByRole('button', { name: 'Обновить' })).toBeEnabled()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})

test('смена почты: пароль и TOTP, код из письма, новая почта в кабинете', async ({ page }) => {
  await restore()
  rmSync(E2E_MAIL_FILE, { force: true })
  const owner = JSON.parse(readFileSync(OWNER_STATE, 'utf8')) as OwnerState
  const totp = new TOTP({ secret: Secret.fromBase32(owner.secret) })
  // Коды владельца уже тратили тесты входа: защита от повтора не должна мешать этому тесту.
  await pool.query(`update auth_guard set totp_last_step = null, failed_logins = 0, locked_until = null where user_id = (select id from "user" where email = $1)`, [E2E_USERS.owner])

  await open(page)
  const form = page.locator('[data-email-change]')
  await form.getByLabel('Новая почта').fill('owner-new@e2e.test')
  await form.getByLabel('Текущий пароль').fill('wrong password 123')
  await form.getByLabel('Код из приложения').fill(codeAfter(totp, 0))
  await form.getByRole('button', { name: 'Получить код' }).click()
  await expect(form.getByRole('alert')).toContainText('Неверный пароль или код')

  await form.getByLabel('Текущий пароль').fill(E2E_PASSWORD)
  await form.getByLabel('Код из приложения').fill(codeAfter(totp, 0))
  await form.getByRole('button', { name: 'Получить код' }).click()
  await expect(form.getByLabel('Код из письма')).toBeVisible()

  const sent = () => readFileSync(E2E_MAIL_FILE, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { to: string; text: string })
  const code = /\b\d{6}\b/.exec(sent().find((m) => m.to === 'owner-new@e2e.test')!.text)![0]
  await form.getByLabel('Код из письма').fill(code)
  await form.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(form.getByRole('status')).toContainText('Почта изменена')
  await expect(page.locator('[data-account-email]')).toHaveText('owner-new@e2e.test')
  expect(sent().some((m) => m.to === E2E_USERS.owner && !m.text.includes(code))).toBe(true)
  // Сессия та же и кабинет открывается уже по новой почте.
  await page.goto('/dashboard')
  await expect(page.locator('[data-dashboard]')).toBeVisible()
})

// Последним: закрывает общую сессию владельца, после этого проекта тестов с ней нет.
test('входы: закрыть одно устройство, потом выйти на всех', async ({ page, context }) => {
  await restore()
  const owner = `(select id from "user" where email = '${E2E_USERS.owner}')`
  await pool.query(`delete from session where user_id = ${owner} and id like 'e2e-%'`)
  for (const [id, ua] of [['e2e-app', 'deploy-dashboard/0.1.0 (linux)'], ['e2e-phone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile/15E148 Safari/604.1']]) {
    await pool.query(`insert into session (id, token, user_id, user_agent, ip_address, expires_at, created_at, updated_at) values ($1, $1, ${owner}, $2, '203.0.113.7', now() + interval '1 day', now(), now())`, [id, ua])
  }
  await open(page)
  const list = page.locator('[data-sessions]')
  await expect(list.locator('[data-session="e2e-phone"]')).toContainText('Safari, iPhone')
  const app = list.locator('[data-session="e2e-app"]')
  await expect(app).toContainText('Приложение DEPLOY, Linux')
  await app.getByRole('button', { name: 'Закрыть' }).click()
  await expect(app).toHaveCount(0)
  await expect(list.locator('[data-session="e2e-phone"]')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

  await list.getByRole('button', { name: 'Выйти на всех устройствах' }).click()
  await list.getByRole('button', { name: 'Отмена' }).click()
  await list.getByRole('button', { name: 'Выйти на всех устройствах' }).click()
  await list.getByRole('button', { name: 'Да, выйти везде и здесь' }).click()
  await expect(page).toHaveURL(/\/dashboard\/login/)
  expect((await pool.query(`select 1 from session where user_id = ${owner}`)).rowCount).toBe(0)
  expect((await context.request.get('/api/app/home')).status()).toBe(401)
})
