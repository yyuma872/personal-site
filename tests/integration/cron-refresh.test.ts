import { beforeEach, describe, expect, it, vi } from 'vitest'

const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath }))
const env = vi.hoisted(() => ({ CRON_SECRET: undefined as string | undefined }))
vi.mock('@/env', () => ({ getEnv: () => env }))
const { POST } = await import('@/app/api/cron/refresh/route')

const call = (authorization?: string) => POST(new Request('http://localhost/api/cron/refresh', { method: 'POST', headers: authorization ? { authorization } : {} }))

describe('POST /api/cron/refresh', () => {
  beforeEach(() => {
    env.CRON_SECRET = 'x'.repeat(20)
    revalidatePath.mockClear()
  })
  it('без секрета в настройках 503, с чужим или без него 401: кэш не трогается', async () => {
    expect((await call()).status).toBe(401)
    expect((await call(`Bearer ${'y'.repeat(20)}`)).status).toBe(401)
    env.CRON_SECRET = undefined
    expect((await call('Bearer undefined')).status).toBe(503)
    expect(revalidatePath).not.toHaveBeenCalled()
  })
  it('с секретом сбрасывает все страницы', async () => {
    expect((await call(`Bearer ${'x'.repeat(20)}`)).status).toBe(200)
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })
})
