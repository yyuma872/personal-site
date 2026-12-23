import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { dashboardLayout, orderClicks, user } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'

// Охрана подменена: проверяется логика action'ов, а сама requireOwner покрыта в guard.test.ts.
const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', () => ({
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1' } }
  },
}))

const { getLayout, saveLayout } = await import('@/server/dashboard')
const { getClicks } = await import('@/server/clicks')

const db = getDb()
afterAll(() => getPool().end())

beforeEach(async () => {
  guard.fail = null
  await db.delete(dashboardLayout)
  await db.delete(orderClicks)
  await db.insert(user).values({ id: 'owner-1', name: 'Owner', email: 'owner-dash@test.local' }).onConflictDoNothing()
})

describe('getLayout / saveLayout', () => {
  it('без сохранённого порядка отдаёт порядок по умолчанию', async () => {
    expect((await getLayout()).map((t) => `${t.id}:${t.size}`)).toEqual(['orderClicks:L', 'botStatus:S', 'quickUpload:S', 'recentDocs:M', 'recentNotes:M'])
  })
  it('сохраняет порядок и перезаписывает его', async () => {
    await saveLayout([{ id: 'recentNotes', size: 'L' }, { id: 'orderClicks', size: 'S' }])
    expect(await getLayout()).toEqual([{ id: 'recentNotes', size: 'L' }, { id: 'orderClicks', size: 'S' }])
    await saveLayout([{ id: 'botStatus', size: 'M' }])
    expect(await getLayout()).toEqual([{ id: 'botStatus', size: 'M' }])
  })
  it('не сохраняет неизвестный виджет и дубли', async () => {
    await expect(saveLayout([{ id: 'evil', size: 'S' }])).rejects.toThrow()
    await expect(saveLayout([{ id: 'orderClicks', size: 'S' }, { id: 'orderClicks', size: 'L' }])).rejects.toThrow()
    expect(await getLayout()).toHaveLength(5)
  })
  it('без владельца отказывает и не пишет в БД', async () => {
    guard.fail = 401
    await expect(saveLayout([{ id: 'botStatus', size: 'S' }])).rejects.toBeInstanceOf(OwnerError)
    await expect(getLayout()).rejects.toBeInstanceOf(OwnerError)
    guard.fail = null
    expect(await getLayout()).toHaveLength(5)
  })
})

describe('getClicks', () => {
  it('отдаёт 60 дней, пропущенные дни — нули, дни по Алматы', async () => {
    const now = new Date('2026-12-13T19:30:00Z') // уже 14 декабря в Алматы
    await db.insert(orderClicks).values([
      { day: '2026-12-14', count: 5 },
      { day: '2026-12-13', count: 2 },
      { day: '2026-11-20', count: 7 },
    ])
    const { days, counts } = await getClicks(now)
    expect(days).toHaveLength(60)
    expect(days.at(-1)).toBe('2026-12-14')
    expect(counts.at(-1)).toBe(5)
    expect(counts.at(-2)).toBe(2)
    expect(counts.at(-3)).toBe(0)
    expect(counts[days.indexOf('2026-11-20')]).toBe(7)
  })
})
