import { expect, test } from '@playwright/test'
import { ipFor } from './support/env'

test('клик по «Заказать» шлёт beacon, сервер отвечает 204, Telegram открывается', async ({ page, context }) => {
  // В Telegram не ходим: t.me отвечает заглушкой, проверяем только адрес.
  await context.route('https://t.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }))
  await page.goto('/ru')
  const cta = page.locator('[data-section=cta] a[data-order]')
  await cta.scrollIntoViewIfNeeded()

  const beacon = page.waitForResponse((r) => r.url().endsWith('/api/track/order') && r.request().method() === 'POST')
  const popup = context.waitForEvent('page')
  await cta.click()

  expect((await beacon).status()).toBe(204)
  expect((await popup).url()).toMatch(/^https:\/\/t\.me\//)
})

test('GET и чужой источник не принимаются', async ({ request }, info) => {
  const headers = { 'x-forwarded-for': ipFor(info) }
  expect((await request.get('/api/track/order', { headers })).status()).toBe(405)
  expect((await request.post('/api/track/order', { headers: { ...headers, 'sec-fetch-site': 'cross-site' } })).status()).toBe(403)
})
