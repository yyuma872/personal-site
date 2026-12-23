import { expect, test } from '@playwright/test'
import { ipFor } from './support/env'

test('отправка формы открывает Telegram и шлёт анонимный beacon, сервер отвечает 204', async ({ page, context }) => {
  // В Telegram не ходим: t.me отвечает заглушкой, проверяем только адрес.
  await context.route('https://t.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }))
  await page.goto('/ru')
  await expect(page.locator('.lp')).toHaveAttribute('data-live', 'on', { timeout: 15_000 })
  await page.evaluate(() => document.querySelector('#form')!.scrollIntoView({ behavior: 'instant' }))
  await page.locator('#nm').fill('Айдана')

  const beacon = page.waitForResponse((r) => r.url().endsWith('/api/track/order') && r.request().method() === 'POST')
  const popup = context.waitForEvent('page')
  await page.locator('#form button[type=submit]').click()

  const response = await beacon
  expect(response.status()).toBe(204)
  expect(response.request().postData() ?? '').toBe('')
  expect((await popup).url()).toMatch(/^https:\/\/t\.me\//)
})

test('GET и чужой источник не принимаются', async ({ request }, info) => {
  const headers = { 'x-forwarded-for': ipFor(info) }
  expect((await request.get('/api/track/order', { headers })).status()).toBe(405)
  expect((await request.post('/api/track/order', { headers: { ...headers, 'sec-fetch-site': 'cross-site' } })).status()).toBe(403)
})
