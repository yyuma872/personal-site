import { createHash } from 'node:crypto'
import type { TestInfo } from '@playwright/test'

// Только для e2e и только для тестовой БД (её global setup очищает целиком). В рабочем окружении этих значений нет.
export const E2E_PORT = Number(process.env.PORT ?? 3000)
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`
// Вторая копия сайта из той же базы с LEADS_STORE=on: заявки сохраняются. Основной сервер работает с off.
export const E2E_ON_PORT = E2E_PORT + 1
export const E2E_ON_URL = `http://localhost:${E2E_ON_PORT}`
export const E2E_AUTH_SECRET = 'e2e-only-better-auth-secret-not-for-production'
// Бот и Mini App (этап 2d): тестовый токен и владелец. Подпись initData в тестах делается этим токеном, сервер проверяет им же.
export const E2E_TG_TOKEN = '123456:E2E-TEST-TOKEN-abcdefghijklmnop'
export const E2E_TG_OWNER_ID = 4242
export const E2E_TG_WEBHOOK_SECRET = 'e2e-webhook-secret'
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

// Пользователи для неверных паролей: блокировка идёт по аккаунту (10 неудач подряд закрывают вход на 15 минут),
// поэтому у каждого теста и каждого проекта свой аккаунт, а владелец неверных паролей не получает.
export const FAILING_KINDS = ['badpass', 'brute', 'screen', 'lock'] as const
export const FAILING_SIDES = ['desktop', 'mobile'] as const
export const failingUser = (kind: (typeof FAILING_KINDS)[number], info: TestInfo) =>
  `${kind}-${info.project.name.startsWith('mobile') ? 'mobile' : 'desktop'}@e2e.test`

// Секрет TOTP и резервные коды владельца пишет проект setup (auth.setup.ts) после первой настройки через экран.
// Письма сервера e2e пишутся сюда вместо отправки (mail-mode.ts): в сеть ничего не уходит.
export const E2E_MAIL_FILE = 'tests/e2e/.auth/mail.jsonl'
export const OWNER_STATE = 'tests/e2e/.auth/owner.json'
// Сессия владельца после первого входа: остальные спецификации кабинета берут её через storageState.
export const OWNER_SESSION = 'tests/e2e/.auth/owner-session.json'
// totpStep: шаг (30 с) кода, которым владелец подтвердил TOTP при первой настройке.
export type OwnerState = { secret: string; backupCodes: string[]; totpStep: number }

// Код TOTP принимается один раз, и только шаг новее последнего принятого (security-2b: защита от повтора).
// Код для шага max(текущий, после - 1 + 1): принимается окном ±1 шаг и не совпадает с уже использованным.
const STEP_MS = 30_000
export const totpStepNow = () => Math.floor(Date.now() / STEP_MS)
export const codeAfter = (totp: { generate: (o: { timestamp: number }) => string }, usedStep: number) =>
  totp.generate({ timestamp: Math.max(totpStepNow(), usedStep + 1) * STEP_MS })

// Global setup передаёт otpauth-URI вспомогательных пользователей воркерам через окружение.
export const totpEnv = (user: keyof typeof E2E_USERS) => `E2E_TOTP_${user.toUpperCase()}`

// Rate limit считается на IP + путь: у каждого теста свой адрес в X-Forwarded-For, тесты не мешают друг другу.
export function ipFor(info: TestInfo): string {
  const h = createHash('sha256').update(`${info.testId}:${info.project.name}:${info.retry}`).digest()
  return `10.${h[0]}.${h[1]}.${h[2] || 1}`
}
