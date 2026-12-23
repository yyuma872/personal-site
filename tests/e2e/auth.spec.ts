import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { TOTP, Secret, URI } from 'otpauth'
import { E2E_BASE_URL, E2E_PASSWORD, E2E_USERS, OWNER_STATE, codeAfter, failingUser, ipFor, totpEnv, type OwnerState } from './support/env'

// Вход владельца (задача 3): пароль → TOTP, охрана /dashboard и /api, rate limit, закрытая регистрация.
// Владельца с настроенным TOTP готовит проект setup (auth.setup.ts), остальных пользователей — global-setup.ts.

const owner = () => JSON.parse(readFileSync(OWNER_STATE, 'utf8')) as OwnerState
// Код принимается один раз: шаг новее того, которым владелец подтвердил TOTP в setup.
const ownerCode = () => codeAfter(new TOTP({ secret: Secret.fromBase32(owner().secret) }), owner().totpStep)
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
  test('пароль ведёт на шаг кода, верный код открывает кабинет и API документов', async ({ page }, info) => {
    // Код TOTP одноразовый, а у владельца один секрет на оба проекта: код из приложения проверяем на десктопе, на мобильном вход покрыт резервным кодом.
    test.skip(info.project.name !== 'desktop-1440')
    await submitPassword(page, E2E_USERS.owner)
    const step = page.locator('[data-step="totp"]')
    await expect(step.getByRole('heading', { name: 'Код из приложения' })).toBeVisible()
    await expect(step.locator('[data-code-digit]').first()).toBeFocused()

    await step.locator('[data-code-digit]').first().fill(ownerCode())
    await page.waitForURL('/dashboard')
    await expect(page.locator('[data-dashboard]')).toContainText(E2E_USERS.owner)
    // Охрана пропускает владельца: список документов.
    expect((await page.request.get('/api/documents')).status()).toBe(200)
  })

  test('неверный код показывает ошибку и очищает поля', async ({ page }) => {
    await submitPassword(page, E2E_USERS.wrong)
    const step = page.locator('[data-step="totp"]')
    await step.locator('[data-code-digit]').first().fill(wrongCode(totpOf('wrong').generate()))
    await expect(step.locator('[data-code-error]')).toHaveText('Неверный код. Введите новый из приложения.')
    await expect(step.locator('[data-code-digit]').first()).toHaveValue('')
    await expect(page).toHaveURL(/\/dashboard\/login$/)
  })

  test('неверный пароль показывает ошибку в форме', async ({ page }, info) => {
    await submitPassword(page, failingUser('badpass', info), 'not-the-password')
    await expect(page.locator('[data-field-error]')).toHaveText('Неверная почта или пароль')
    await expect(page.locator('[data-step="password"]')).toBeVisible()
  })

  test('сбой сервера, чужой адрес и обрыв связи не называются неверным паролем', async ({ page }, info) => {
    const url = '**/api/auth/sign-in/email'
    const error = page.locator('[data-field-error]')
    await page.route(url, (r) => r.fulfill({ status: 500, body: '' }))
    await submitPassword(page, failingUser('badpass', info), 'not-the-password')
    await expect(error).toContainText('ошибка 500')
    await page.unroute(url)
    await page.route(url, (r) => r.fulfill({ status: 403, json: { code: 'INVALID_ORIGIN' } }))
    await page.locator('[data-step="password"] button[type="submit"]').click()
    await expect(error).toContainText('BETTER_AUTH_URL')
    await page.unroute(url)
    await page.route(url, (r) => r.abort())
    await page.locator('[data-step="password"] button[type="submit"]').click()
    await expect(error).toHaveText('Нет связи с сервером')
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

  test('не владелец даже с пройденным вторым фактором получает 403', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-1440') // код TOTP stranger одноразовый
    await api(page.request, '/sign-in/email', { email: E2E_USERS.stranger, password: E2E_PASSWORD })
    const verified = await api(page.request, '/two-factor/verify-totp', { code: totpOf('stranger').generate({ timestamp: Date.now() }) })
    expect(verified.status()).toBe(200)
    expect((await page.request.get('/api/documents')).status()).toBe(403)
  })
})

test.describe('перебор и регистрация', () => {
  test('после 5 неверных паролей подряд шестая попытка получает 429', async ({ request }, info) => {
    const email = failingUser('brute', info)
    for (let i = 0; i < 5; i++) {
      expect((await api(request, '/sign-in/email', { email, password: `wrong-password-${i}` })).status()).toBe(401)
    }
    const blocked = await api(request, '/sign-in/email', { email, password: E2E_PASSWORD })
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

  test('после 10 неверных паролей аккаунт закрыт на 15 минут, смена IP не помогает', async ({ request }, info) => {
    const email = failingUser('lock', info)
    const from = (ip: string, password: string) =>
      request.post('/api/auth/sign-in/email', { data: { email, password }, headers: { origin: E2E_BASE_URL, 'x-forwarded-for': ip } })
    // Лимит по IP (5 в минуту) обходят подменой X-Forwarded-For: десять попыток с двух адресов.
    for (let i = 0; i < 5; i++) expect((await from(ip, `wrong-password-${i}`)).status()).toBe(401)
    for (let i = 5; i < 10; i++) expect((await from(`172.16.${ip.split('.').slice(2).join('.')}`, `wrong-password-${i}`)).status()).toBe(401)
    const blocked = await from('192.0.2.77', E2E_PASSWORD)
    expect(blocked.status()).toBe(429)
    expect(Number(blocked.headers()['x-retry-after'])).toBeGreaterThan(14 * 60)
  })

  test('экран показывает 429 понятным сообщением', async ({ page, request }, info) => {
    const email = failingUser('screen', info)
    for (let i = 0; i < 5; i++) await api(request, '/sign-in/email', { email, password: `wrong-password-${i}` })
    await submitPassword(page, email)
    await expect(page.locator('[data-field-error]')).toContainText('Слишком много попыток')
  })

  test('регистрация /api/auth/sign-up/email отвечает ошибкой, войти новым пользователем нельзя', async ({ request }) => {
    const email = `intruder-${ip}@e2e.test`
    const res = await api(request, '/sign-up/email', { email, password: 'intruder-password-123', name: 'x' })
    expect(res.status()).toBe(400)
    expect((await api(request, '/sign-in/email', { email, password: 'intruder-password-123' })).status()).toBe(401)
  })
})
