import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { orderClicks } from '@/server/db/schema'
import { almatyDay } from '@/lib/dashboard/clicks'

const { POST, resetLimiter } = await import('@/app/api/track/order/route')

const db = getDb()
afterAll(() => getPool().end())
afterEach(() => vi.unstubAllEnvs())
beforeEach(async () => {
  resetLimiter()
  await db.delete(orderClicks)
})

const req = (headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) =>
  new Request('http://site.test/api/track/order', { method: 'POST', headers })

describe('POST /api/track/order', () => {
  it('увеличивает счётчик за сегодня по Алматы, ответ 204', async () => {
    const res = await POST(req())
    expect(res.status).toBe(204)
    await POST(req())
    const rows = await db.select().from(orderClicks)
    expect(rows).toEqual([{ day: almatyDay(new Date()), count: 2 }])
    expect(Object.keys(rows[0]).sort()).toEqual(['count', 'day'])
  })
  it('параллельные клики не теряются', async () => {
    await Promise.all(Array.from({ length: 10 }, () => POST(req())))
    expect((await db.select().from(orderClicks))[0].count).toBe(10)
  })
  it('чужой источник получает 403 и ничего не пишет', async () => {
    const res = await POST(req({ 'sec-fetch-site': 'cross-site' }))
    expect(res.status).toBe(403)
    expect(await db.select().from(orderClicks)).toHaveLength(0)
  })
  it('за nginx: 31-й запрос за минуту с одного IP даёт 429 и не считается', async () => {
    vi.stubEnv('TRUSTED_PROXY', 'nginx')
    const headers = { 'sec-fetch-site': 'same-origin', 'x-real-ip': '9.9.9.9' }
    for (let i = 0; i < 30; i++) expect((await POST(req(headers))).status).toBe(204)
    expect((await POST(req(headers))).status).toBe(429)
    expect((await db.select().from(orderClicks))[0].count).toBe(30)
    expect((await POST(req({ ...headers, 'x-real-ip': '8.8.8.8' }))).status).toBe(204)
  })
  it('без прокси (TRUSTED_PROXY пуст) подменённый X-Forwarded-For не обходит лимит', async () => {
    vi.stubEnv('TRUSTED_PROXY', '')
    for (let i = 0; i < 30; i++) expect((await POST(req({ 'sec-fetch-site': 'same-origin', 'x-forwarded-for': `198.51.100.${i}` }))).status).toBe(204)
    expect((await POST(req({ 'sec-fetch-site': 'same-origin', 'x-forwarded-for': '198.51.100.250' }))).status).toBe(429)
  })
})
