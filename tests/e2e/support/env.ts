import { createHash } from 'node:crypto'
import type { TestInfo } from '@playwright/test'

// Только для e2e и только для тестовой БД (её global setup очищает целиком). В рабочем окружении этих значений нет.
export const E2E_PORT = Number(process.env.PORT ?? 3000)
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`
export const E2E_AUTH_SECRET = 'e2e-only-better-auth-secret-not-for-production'
export const E2E_PASSWORD = 'e2e-password-not-secret'

export const E2E_USERS = {
  owner: 'owner@e2e.test',
  // Вошёл паролем, второй фактор не настраивал.
  nofactor: 'nofactor@e2e.test',
  // Со вторым фактором, но не владелец.
  stranger: 'stranger@e2e.test',
  // Для неверных кодов: отдельные пользователи, чтобы блокировка аккаунта не задела остальные тесты.
  wrong: 'wrong@e2e.test',
  flood: 'flood@e2e.test',
} as const

// Секрет TOTP и резервные коды владельца пишет проект setup (auth.setup.ts) после первой настройки через экран.
export const OWNER_STATE = 'tests/e2e/.auth/owner.json'
// Сессия владельца после первого входа: остальные спецификации кабинета берут её через storageState.
export const OWNER_SESSION = 'tests/e2e/.auth/owner-session.json'
export type OwnerState = { secret: string; backupCodes: string[] }

// Global setup передаёт otpauth-URI вспомогательных пользователей воркерам через окружение.
export const totpEnv = (user: keyof typeof E2E_USERS) => `E2E_TOTP_${user.toUpperCase()}`

// Rate limit считается на IP + путь: у каждого теста свой адрес в X-Forwarded-For, тесты не мешают друг другу.
export function ipFor(info: TestInfo): string {
  const h = createHash('sha256').update(`${info.testId}:${info.project.name}:${info.retry}`).digest()
  return `10.${h[0]}.${h[1]}.${h[2] || 1}`
}
