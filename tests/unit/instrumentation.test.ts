import { randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'

const good = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  DOCS_KEK: randomBytes(32).toString('base64'),
  STORAGE_DRIVER: 'fs',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  BETTER_AUTH_URL: 'http://localhost:3000',
  OWNER_EMAIL: 'owner@example.com',
}

// Next 16 при ошибке в register не завершает процесс, а отвечает 500 на каждый запрос.
// Поэтому register сам завершает процесс с кодом 1: в тесте exit подменён, чтобы не убить vitest.
function spyExit() {
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
    throw new Error('process.exit')
  }) as never)
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  return { exit, error }
}

async function registerWith(env: Record<string, string | undefined>) {
  vi.resetModules()
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  const { register } = await import('@/instrumentation')
  return register()
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('instrumentation.register', () => {
  it('на node runtime без OWNER_EMAIL завершает процесс', async () => {
    const { exit } = spyExit()
    vi.stubEnv('OWNER_EMAIL', undefined)
    await expect(registerWith({ ...good, OWNER_EMAIL: undefined, NEXT_RUNTIME: 'nodejs' })).rejects.toThrow('process.exit')
    expect(exit).toHaveBeenCalledWith(1)
  })

  it('на node runtime с неверным DOCS_KEK завершает процесс с кодом 1 и называет переменную', async () => {
    const { exit, error } = spyExit()
    const bad = randomBytes(16).toString('base64')
    await expect(registerWith({ ...good, NEXT_RUNTIME: 'nodejs', DOCS_KEK: bad })).rejects.toThrow('process.exit')
    expect(exit).toHaveBeenCalledWith(1)
    expect(String(error.mock.calls[0])).toMatch(/DOCS_KEK/)
    expect(String(error.mock.calls[0])).not.toContain(bad)
  })

  it('на node runtime без DOCS_KEK завершает процесс', async () => {
    const { exit } = spyExit()
    vi.stubEnv('DOCS_KEK', undefined)
    await expect(registerWith({ ...good, DOCS_KEK: undefined, NEXT_RUNTIME: 'nodejs' })).rejects.toThrow('process.exit')
    expect(exit).toHaveBeenCalledWith(1)
  })

  it('на node runtime с корректным окружением проходит', async () => {
    const { exit } = spyExit()
    await expect(registerWith({ ...good, NEXT_RUNTIME: 'nodejs' })).resolves.toBeUndefined()
    expect(exit).not.toHaveBeenCalled()
  })

  it('на edge runtime окружение не проверяет', async () => {
    const { exit } = spyExit()
    await expect(registerWith({ NEXT_RUNTIME: 'edge', DOCS_KEK: 'bad' })).resolves.toBeUndefined()
    expect(exit).not.toHaveBeenCalled()
  })
})
