import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { TOTP, Secret, URI } from 'otpauth'
import { E2E_BASE_URL, E2E_PASSWORD, E2E_USERS, OWNER_STATE, ipFor, totpEnv, type OwnerState } from './support/env'

// Вход владельца (задача 3): пароль → TOTP, охрана /dashboard и /api, rate limit, закрытая регистрация.
// Владельца с настроенным TOTP готовит проект setup (auth.setup.ts), остальных пользователей — global-setup.ts.

const owner = () => JSON.parse(readFileSync(OWNER_STATE, 'utf8')) as OwnerState
const ownerCode = () => new TOTP({ secret: Secret.fromBase32(owner().secret) }).generate()
const totpOf = (user: 'stranger' | 'wrong' | 'flood') => URI.parse(process.env[totpEnv(user)]!)
// Гарантированно неверный код: верный со сдвигом.
const wrongCode = (right: string) => String((Number(right) + 500_000) % 1_000_000).padStart(6, '0')

let ip = ''
test.beforeEach(async ({ page }, info) => {
  ip = ipFor(info)
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': ip })
})

const api = (request: APIRequestContext, path: string, data: unknown) =>
  request.post(`/api/auth${path}`, { data, headers: { origin: E2E_BASE_URL, 'x-forwarded-for': ip } })

async function submitPassword(page: Page, email: string, password = E2E_PASSWORD) {
  await page.goto('/dashboard/login')
  await page.getByLabel('Почта').fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Войти' }).click()
}

test.describe('экран входа', () => {
  test('пароль ведёт на шаг кода, верный код открывает кабинет и API документов', async ({ page }) => {
    await submitPassword(page, E2E_USERS.owner)
    const step = page.locator('[data-step="totp"]')
    await expect(step.getByRole('heading', { name: 'Код из приложения' })).toBeVisible()
    await expect(step.locator('[data-code-digit]').first()).toBeFocused()

    await step.locator('[data-code-digit]').first().fill(ownerCode())
    await page.waitForURL('/dashboard')
    await expect(page.locator('[data-dashboard]')).toContainText(E2E_USERS.owner)
    // Охрана пропускает владельца; сам API документов появится в задаче 6.
    expect((await page.request.get('/api/documents')).status()).toBe(501)
  })

  test('неверный код показывает ошибку и очищает поля', async ({ page }) => {
    await submitPassword(page, E2E_USERS.wrong)
    const step = page.locator('[data-step="totp"]')
    await step.locator('[data-code-digit]').first().fill(wrongCode(totpOf('wrong').generate()))
    await expect(step.locator('[data-code-error]')).toHaveText('Неверный код. Введите новый из приложения.')
    await expect(step.locator('[data-code-digit]').first()).toHaveValue('')
    await expect(page).toHaveURL(/\/dashboard\/login$/)
  })

  test('неверный пароль показывает ошибку в форме', async ({ page }) => {
    await submitPassword(page, E2E_USERS.owner, 'not-the-password')
    await expect(page.locator('[data-field-error]')).toHaveText('Неверная почта или пароль')
    await expect(page.locator('[data-step="password"]')).toBeVisible()
  })

  test('резервный код вместо кода из приложения открывает кабинет', async ({ page }, info) => {
    await submitPassword(page, E2E_USERS.owner)
    await page.getByRole('button', { name: 'Ввести резервный код' }).click()
    // У каждого проекта свой код: каждый срабатывает один раз.
    await page.getByLabel('Код', { exact: true }).fill(owner().backupCodes[info.project.name.startsWith('mobile') ? 1 : 0])
    await page.locator('[data-step="totp"]').getByRole('button', { name: 'Войти' }).click()
    await page.waitForURL('/dashboard')
  })
})

test.describe('охрана кабинета', () => {
  test('без сессии /dashboard уводит на вход, /api/documents отвечает 401', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/dashboard\/login$/)
    expect((await page.request.get('/api/documents')).status()).toBe(401)
  })

  test('после пароля владельца без кода сессии нет: /api/documents 401, /dashboard уводит на вход', async ({ page }) => {
    const res = await api(page.request, '/sign-in/email', { email: E2E_USERS.owner, password: E2E_PASSWORD })
    expect(await res.json()).toMatchObject({ twoFactorRedirect: true })
    expect((await page.context().cookies()).some((c) => c.name.endsWith('session_token'))).toBe(false)
    expect((await page.request.get('/api/documents')).status()).toBe(401)
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/dashboard\/login$/)
  })

  // Сессия владельца без настроенного TOTP проверяется в auth.setup.ts (до первой настройки).
  test('чужая сессия без второго фактора не открывает /dashboard и /api/documents (403)', async ({ page }) => {
    const res = await api(page.request, '/sign-in/email', { email: E2E_USERS.nofactor, password: E2E_PASSWORD })
    expect(res.status()).toBe(200)
    expect((await page.context().cookies()).some((c) => c.name.endsWith('session_token'))).toBe(true)

    expect((await page.request.get('/api/documents')).status()).toBe(403)
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/dashboard\/login$/)
  })

  test('не владелец даже с пройденным вторым фактором получает 403', async ({ page }) => {
    await api(page.request, '/sign-in/email', { email: E2E_USERS.stranger, password: E2E_PASSWORD })
    const verified = await api(page.request, '/two-factor/verify-totp', { code: totpOf('stranger').generate() })
    expect(verified.status()).toBe(200)
    expect((await page.request.get('/api/documents')).status()).toBe(403)
  })
})

test.describe('перебор и регистрация', () => {
  test('после 5 неверных паролей подряд шестая попытка получает 429', async ({ request }) => {
    for (let i = 0; i < 5; i++) {
      expect((await api(request, '/sign-in/email', { email: E2E_USERS.owner, password: `wrong-password-${i}` })).status()).toBe(401)
    }
    const blocked = await api(request, '/sign-in/email', { email: E2E_USERS.owner, password: E2E_PASSWORD })
    expect(blocked.status()).toBe(429)
    expect(Number(blocked.headers()['x-retry-after'])).toBeGreaterThan(0)
  })

  test('после 5 неверных кодов подряд шестая проверка получает 429', async ({ request }) => {
    await api(request, '/sign-in/email', { email: E2E_USERS.flood, password: E2E_PASSWORD })
    const bad = wrongCode(totpOf('flood').generate())
    for (let i = 0; i < 5; i++) {
      expect((await api(request, '/two-factor/verify-totp', { code: bad })).status()).toBe(401)
    }
    expect((await api(request, '/two-factor/verify-totp', { code: totpOf('flood').generate() })).status()).toBe(429)
  })

  test('экран показывает 429 понятным сообщением', async ({ page, request }) => {
    for (let i = 0; i < 5; i++) await api(request, '/sign-in/email', { email: E2E_USERS.owner, password: `wrong-password-${i}` })
    await submitPassword(page, E2E_USERS.owner)
    await expect(page.locator('[data-field-error]')).toContainText('Слишком много попыток')
  })

  test('регистрация /api/auth/sign-up/email отвечает ошибкой, войти новым пользователем нельзя', async ({ request }) => {
    const email = `intruder-${ip}@e2e.test`
    const res = await api(request, '/sign-up/email', { email, password: 'intruder-password-123', name: 'x' })
    expect(res.status()).toBe(400)
    expect((await api(request, '/sign-in/email', { email, password: 'intruder-password-123' })).status()).toBe(401)
  })
})
