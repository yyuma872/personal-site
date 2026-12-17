import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test as setup } from '@playwright/test'
import { TOTP, Secret } from 'otpauth'
import { E2E_PASSWORD, E2E_USERS, OWNER_SESSION, OWNER_STATE, ipFor, totpStepNow, type OwnerState } from './support/env'

// Первый вход владельца через экран: пароль → QR и резервные коды → код → кабинет.
// Секрет берётся из «ключа для ручного ввода» на экране, дальше остальные тесты считают коды по нему.
setup('первый вход: пароль, настройка TOTP с резервными кодами, кабинет', async ({ page }, info) => {
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': ipFor(info) })
  await page.goto('/dashboard/login')
  await page.getByLabel('Почта').fill(E2E_USERS.owner)
  await page.getByLabel('Пароль', { exact: true }).fill(E2E_PASSWORD)
  await page.getByRole('button', { name: 'Войти' }).click()

  const step = page.locator('[data-step="setup"]')
  await expect(step.getByRole('heading', { name: 'Первая настройка' })).toBeVisible()
  await expect(step.locator('[data-totp-qr]')).toBeVisible()
  const codes = step.locator('[data-backup-codes] li')
  await expect(codes).toHaveCount(10)
  await expect(codes.first()).not.toBeEmpty()
  const backupCodes = await codes.allInnerTexts()
  const secret = (await step.locator('[data-totp-secret]').innerText()).replace(/\s/g, '')
  expect(secret).toMatch(/^[A-Z2-7]+=*$/)

  // Сейчас у владельца сессия после одного пароля, второй фактор не настроен: кабинет и API закрыты (403).
  expect((await page.request.get('/api/documents')).status()).toBe(403)
  const dash = await page.request.get('/dashboard', { maxRedirects: 0 })
  expect(dash.status()).toBe(307)
  expect(dash.headers()['location']).toMatch(/\/dashboard\/login$/)

  // Код не принимается, пока не отмечено, что резервные коды сохранены.
  await expect(step.locator('[data-code-digit]').first()).toBeDisabled()
  await step.getByLabel('Я сохранил коды').check()
  const totpStep = totpStepNow()
  await step.locator('[data-code-digit]').first().fill(new TOTP({ secret: Secret.fromBase32(secret) }).generate({ timestamp: totpStep * 30_000 }))

  await page.waitForURL('/dashboard')
  await expect(page.locator('[data-dashboard]')).toContainText(E2E_USERS.owner)

  await mkdir(path.dirname(OWNER_STATE), { recursive: true })
  await writeFile(OWNER_STATE, JSON.stringify({ secret, backupCodes, totpStep } satisfies OwnerState))
  await page.context().storageState({ path: OWNER_SESSION })
})
