import { describe, expect, it } from 'vitest'
import { clientIp, ipAddressOptions, parseTrustedProxy } from '@/server/client-ip'

const req = (headers: Record<string, string>) => new Request('http://site.test/x', { headers })

describe('clientIp: TRUSTED_PROXY пуст (прокси нет)', () => {
  it('подменённый X-Forwarded-For не влияет на ключ лимита', () => {
    const plain = clientIp(req({}), '')
    expect(clientIp(req({ 'x-forwarded-for': '198.51.100.1' }), '')).toBe(plain)
    expect(clientIp(req({ 'x-forwarded-for': '198.51.100.2' }), '')).toBe(plain)
    expect(clientIp(req({ 'x-real-ip': '198.51.100.3', 'cf-connecting-ip': '198.51.100.4' }), '')).toBe(plain)
  })

  it('без переменной ведёт себя так же, как с пустой', () => {
    expect(clientIp(req({ 'x-forwarded-for': '198.51.100.1' }), undefined)).toBe(clientIp(req({}), ''))
  })
})

describe('clientIp за прокси', () => {
  it('nginx: только X-Real-IP, X-Forwarded-For не читается', () => {
    expect(clientIp(req({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' }), 'nginx')).toBe('203.0.113.7')
    expect(clientIp(req({ 'x-forwarded-for': '198.51.100.1' }), 'nginx')).toBe(clientIp(req({}), 'nginx'))
  })

  it('vercel: X-Vercel-Forwarded-For', () => {
    expect(clientIp(req({ 'x-vercel-forwarded-for': '203.0.113.8' }), 'vercel')).toBe('203.0.113.8')
  })

  it('cloudflare: CF-Connecting-IP', () => {
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '198.51.100.1' }), 'cloudflare')).toBe('203.0.113.9')
  })

  it('список адресов прокси: цепочка X-Forwarded-For разбирается справа, доверенные звенья пропускаются', () => {
    const proxy = '10.0.0.5,10.1.0.0/16'
    expect(clientIp(req({ 'x-forwarded-for': '198.51.100.1, 203.0.113.10, 10.1.2.3, 10.0.0.5' }), proxy)).toBe('203.0.113.10')
  })
})

describe('parseTrustedProxy', () => {
  it('принимает пусто, nginx, vercel, cloudflare и список IP или CIDR', () => {
    for (const v of ['', ' ', 'nginx', 'vercel', 'cloudflare', '10.0.0.5', '10.0.0.0/24, ::1']) expect(parseTrustedProxy(v)).not.toBeNull()
  })

  it('отклоняет мусор', () => {
    for (const v of ['nginxx', '10.0.0.0/99', '10.0.0.5,foo']) expect(parseTrustedProxy(v)).toBeNull()
  })

  it('для Better Auth: пусто = ни одного заголовка, а не умолчание x-forwarded-for', () => {
    expect(ipAddressOptions('')).toEqual({ ipAddressHeaders: [] })
    expect(ipAddressOptions('nginx')).toEqual({ ipAddressHeaders: ['x-real-ip'] })
  })
})
