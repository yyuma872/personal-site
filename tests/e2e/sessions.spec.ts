import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { Secret, TOTP } from 'otpauth'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { E2E_USERS, OWNER_SESSION, OWNER_STATE, type OwnerState } from './support/env'

// Закрывает общую сессию владельца: отдельный проект после всех остальных (playwright.config.ts).
test.use({ storageState: OWNER_SESSION })

const pool = new Pool({ connectionString: TEST_DATABASE_URL })
test.afterAll(() => pool.end())

test('входы: закрыть одно устройство, потом выйти на всех', async ({ page, context }) => {
  const owner = `(select id from "user" where email = '${E2E_USERS.owner}')`
  await pool.query(`delete from session where user_id = ${owner} and id like 'e2e-%'`)
  for (const [id, ua] of [['e2e-app', 'deploy-dashboard/0.1.0 (linux)'], ['e2e-phone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile/15E148 Safari/604.1']]) {
    await pool.query(`insert into session (id, token, user_id, user_agent, ip_address, expires_at, created_at, updated_at) values ($1, $1, ${owner}, $2, '203.0.113.7', now() + interval '1 day', now(), now())`, [id, ua])
  }
  await page.goto('/dashboard/settings')
  await page.waitForLoadState('networkidle')
  const list = page.locator('[data-sessions]')
  await expect(list.locator('[data-session="e2e-phone"]')).toContainText('Safari, iPhone')
  const app = list.locator('[data-session="e2e-app"]')
  await expect(app).toContainText('Приложение DEPLOY, Linux')
  const state = JSON.parse(readFileSync(OWNER_STATE, 'utf8')) as OwnerState
  const totp = new TOTP({ secret: Secret.fromBase32(state.secret) })
  // Код принимается один раз: сбрасываем счётчик, чтобы тест не ждал следующего.
  const code = async () => {
    await pool.query(`update auth_guard set totp_last_step = null where user_id = ${owner}`)
    return totp.generate()
  }
  await app.getByRole('button', { name: /^Закрыть вход/ }).click()
  const right = await code()
  await list.getByLabel('Новый код').fill(right === '000000' ? '111111' : '000000')
  await list.getByRole('button', { name: 'Закрыть вход', exact: true }).click()
  await expect(list.getByRole('alert')).toContainText('Код не подошёл')
  await expect(app).toBeVisible()
  await list.getByLabel('Новый код').fill(await code())
  await list.getByRole('button', { name: 'Закрыть вход', exact: true }).click()
  await expect(app).toHaveCount(0)
  await expect(list.locator('[data-session="e2e-phone"]')).toBeVisible()

  await list.getByRole('button', { name: 'Выйти на всех устройствах' }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await list.getByRole('button', { name: 'Отмена' }).click()
  await list.getByRole('button', { name: 'Выйти на всех устройствах' }).click()
  await list.getByLabel('Новый код').fill(await code())
  await list.getByRole('button', { name: 'Выйти везде и здесь' }).click()
  await expect(page).toHaveURL(/\/dashboard\/login/)
  expect((await pool.query(`select 1 from session where user_id = ${owner}`)).rowCount).toBe(0)
  expect((await context.request.get('/api/app/home')).status()).toBe(401)
})
