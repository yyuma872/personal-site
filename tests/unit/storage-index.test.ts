import { randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'

const base = { DATABASE_URL: 'postgres://u:p@localhost:5432/db', DOCS_KEK: randomBytes(32).toString('base64') }

async function loadWith(env: Record<string, string>) {
  vi.resetModules()
  for (const [k, v] of Object.entries({ ...base, ...env })) vi.stubEnv(k, v)
  return import('@/server/storage')
}

afterEach(() => vi.unstubAllEnvs())

describe('getStorage', () => {
  it('STORAGE_DRIVER=fs даёт fs-адаптер', async () => {
    const { getStorage } = await loadWith({ STORAGE_DRIVER: 'fs', STORAGE_FS_DIR: '/tmp/x' })
    expect(getStorage().driver).toBe('fs')
  })

  it('STORAGE_DRIVER=s3 даёт s3-адаптер с forcePathStyle и регионом auto', async () => {
    const { getStorage, s3ClientConfig } = await loadWith({
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: 'https://acc.r2.cloudflarestorage.com',
      S3_BUCKET: 'docs',
      S3_ACCESS_KEY_ID: 'id',
      S3_SECRET_ACCESS_KEY: 'secret',
    })
    expect(getStorage().driver).toBe('s3')
    const { getEnv } = await import('@/env')
    const env = getEnv()
    if (env.STORAGE_DRIVER !== 's3') throw new Error('ожидался s3')
    expect(s3ClientConfig(env)).toEqual({
      endpoint: 'https://acc.r2.cloudflarestorage.com',
      region: 'auto',
      forcePathStyle: true,
      credentials: { accessKeyId: 'id', secretAccessKey: 'secret' },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
  })

  it('возвращает один и тот же экземпляр', async () => {
    const { getStorage } = await loadWith({ STORAGE_DRIVER: 'fs' })
    expect(getStorage()).toBe(getStorage())
  })
})
