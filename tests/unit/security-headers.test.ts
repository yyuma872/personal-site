import { describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import proxy from '@/proxy'
import { commonHeaders, dashboardCsp, publicCsp, storageOrigin, tmaCsp } from '@/config/security-headers'

const directive = (csp: string, name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `))

describe('CSP публичной части (статические страницы, без nonce)', () => {
  const csp = publicCsp(false)

  it.each([
    ['default-src', "'self'"],
    ['img-src', "'self' data: blob:"],
    ['font-src', "'self'"],
    ['connect-src', "'self'"],
    ['frame-ancestors', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['object-src', "'none'"],
  ])('%s %s', (name, value) => {
    expect(directive(csp, name)).toBe(`${name} ${value}`)
  })

  it('скрипты: только свои и inline-бутстрап Next, без eval и чужих источников', () => {
    expect(directive(csp, 'script-src')).toBe("script-src 'self' 'unsafe-inline'")
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).not.toMatch(/https?:/)
  })

  it('unsafe-eval нужен только dev-режиму React', () => {
    expect(directive(publicCsp(true), 'script-src')).toBe("script-src 'self' 'unsafe-inline' 'unsafe-eval'")
  })
})

describe('CSP кабинета (nonce)', () => {
  const csp = dashboardCsp('abc123', false)

  it('скрипты только с nonce и strict-dynamic, без unsafe-inline', () => {
    expect(directive(csp, 'script-src')).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'")
  })

  it('PDF во фрейме того же origin, картинки с blob: для предпросмотра', () => {
    expect(directive(csp, 'frame-src')).toBe("frame-src 'self'")
    expect(directive(csp, 'img-src')).toBe("img-src 'self' data: blob:")
    expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'")
    expect(directive(csp, 'object-src')).toBe("object-src 'none'")
  })
})

describe('остальные заголовки', () => {
  const h = (prod: boolean) => Object.fromEntries(commonHeaders(prod).map(({ key, value }) => [key, value]))

  it('политики без HSTS', () => {
    expect(h(false)).toMatchObject({
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Content-Type-Options': 'nosniff',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
    })
    expect(h(false)['Strict-Transport-Security']).toBeUndefined()
  })

  it('HSTS только в production', () => {
    expect(h(true)['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains')
  })
})

describe('proxy: CSP кабинета', () => {
  const run = (path: string) => proxy(new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: 'better-auth.session_token=t' } }))
  const nonceOf = (res: Response) => /'nonce-([^']+)'/.exec(res.headers.get('content-security-policy') ?? '')?.[1]

  it('ставит CSP с nonce на ответ и передаёт тот же nonce странице в x-nonce', () => {
    const res = run('/dashboard')
    const nonce = nonceOf(res)
    expect(nonce).toMatch(/^[A-Za-z0-9+/=]{16,}$/)
    expect(res.headers.get('x-middleware-request-x-nonce')).toBe(nonce)
    expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(res.headers.get('content-security-policy'))
  })

  it('nonce новый на каждый запрос', () => {
    expect(nonceOf(run('/dashboard'))).not.toBe(nonceOf(run('/dashboard')))
  })

  it('страница входа (без cookie) тоже получает CSP', () => {
    const res = proxy(new NextRequest('http://localhost:3000/dashboard/login'))
    expect(nonceOf(res)).toBeTruthy()
  })

  it('публичные страницы nonce не получают (статические, CSP в next.config)', () => {
    expect(run('/ru').headers.get('content-security-policy')).toBeNull()
  })
})

describe('CSP Mini App (/tma)', () => {
  const csp = tmaCsp(false)

  it('скрипты: свои и telegram.org, больше ничего чужого', () => {
    expect(directive(csp, 'script-src')).toBe("script-src 'self' 'unsafe-inline' https://telegram.org")
    expect(csp.match(/https?:\/\/[^\s;]+/g)).toEqual(['https://telegram.org', 'https://web.telegram.org', 'https://*.telegram.org'])
  })

  it('показ только внутри клиента Telegram, остальное как у сайта', () => {
    expect(directive(csp, 'frame-ancestors')).toBe('frame-ancestors https://web.telegram.org https://*.telegram.org')
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self'")
    expect(directive(csp, 'object-src')).toBe("object-src 'none'")
  })
})

describe('CSP и хранилище музыки', () => {
  const env = { STORAGE_DRIVER: 's3', S3_ENDPOINT: 'https://acc.r2.cloudflarestorage.com/path?x=1' }
  const ORIGIN = 'https://acc.r2.cloudflarestorage.com'

  it('origin только при s3; мусор и пустота дают undefined, а не ошибку', () => {
    expect(storageOrigin(env)).toBe(ORIGIN)
    expect(storageOrigin({ STORAGE_DRIVER: 's3', S3_ENDPOINT: 'http://127.0.0.1:9000' })).toBe('http://127.0.0.1:9000')
    for (const bad of [
      {}, { STORAGE_DRIVER: 's3' }, { STORAGE_DRIVER: 'fs', S3_ENDPOINT: ORIGIN }, { STORAGE_DRIVER: 's3', S3_ENDPOINT: '' },
      { STORAGE_DRIVER: 's3', S3_ENDPOINT: 'не адрес' }, { STORAGE_DRIVER: 's3', S3_ENDPOINT: 'ftp://host' },
      // Маска хоста в CSP не попадает.
      { STORAGE_DRIVER: 's3', S3_ENDPOINT: 'https://*.example.com' },
    ]) {
      expect(storageOrigin(bad)).toBeUndefined()
    }
  })

  it.each([
    ['кабинет', (o?: string) => dashboardCsp('n', false, o)],
    ['Mini App', (o?: string) => tmaCsp(false, o)],
  ])('%s: media-src и connect-src с origin хранилища', (_, build) => {
    expect(directive(build(ORIGIN), 'media-src')).toBe(`media-src 'self' blob: ${ORIGIN}`)
    expect(directive(build(ORIGIN), 'connect-src')).toBe(`connect-src 'self' ${ORIGIN}`)
    expect(directive(build(), 'media-src')).toBe("media-src 'self' blob:")
    expect(directive(build(), 'connect-src')).toBe("connect-src 'self'")
    expect(build(ORIGIN)).not.toContain('unsafe-eval')
    expect(build(ORIGIN)).not.toContain('wasm')
  })

  it('публичные страницы не меняются', () => {
    expect(publicCsp(false)).not.toContain('media-src')
    expect(directive(publicCsp(false), 'connect-src')).toBe("connect-src 'self'")
  })

  it('proxy берёт origin из окружения', () => {
    vi.stubEnv('STORAGE_DRIVER', 's3')
    vi.stubEnv('S3_ENDPOINT', env.S3_ENDPOINT)
    try {
      const res = proxy(new NextRequest('http://localhost:3000/dashboard/login'))
      expect(directive(res.headers.get('content-security-policy')!, 'media-src')).toBe(`media-src 'self' blob: ${ORIGIN}`)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
