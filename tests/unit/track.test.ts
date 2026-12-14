import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRateLimiter, isOwnRequest, sourceKey } from '@/server/track'
import { trackOrderClick } from '@/lib/order-link'

const h = (init: Record<string, string>) => new Headers(init)

describe('createRateLimiter', () => {
  it('пропускает 30 запросов в минуту, 31-й режет', () => {
    const rl = createRateLimiter({ limit: 30, windowMs: 60_000 })
    for (let i = 0; i < 30; i++) expect(rl.hit('a', 1000)).toBe(true)
    expect(rl.hit('a', 1000)).toBe(false)
  })
  it('источники считаются отдельно', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000 })
    expect(rl.hit('a', 0)).toBe(true)
    expect(rl.hit('b', 0)).toBe(true)
    expect(rl.hit('a', 0)).toBe(false)
  })
  it('через минуту окно сбрасывается', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000 })
    rl.hit('a', 0)
    expect(rl.hit('a', 59_999)).toBe(false)
    expect(rl.hit('a', 60_000)).toBe(true)
  })
  it('устаревшие ключи удаляются, память не растёт', () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000, sweepAbove: 10 })
    for (let i = 0; i < 50; i++) rl.hit(`k${i}`, 0)
    rl.hit('fresh', 120_000)
    expect(rl.size()).toBe(1)
  })
})

describe('sourceKey', () => {
  it('берёт первый адрес из x-forwarded-for', () => {
    expect(sourceKey(h({ 'x-forwarded-for': ' 1.2.3.4, 10.0.0.1' }))).toBe('1.2.3.4')
  })
  it('запасной x-real-ip, затем общий ключ', () => {
    expect(sourceKey(h({ 'x-real-ip': '5.6.7.8' }))).toBe('5.6.7.8')
    expect(sourceKey(h({}))).toBe('shared')
  })
})

describe('isOwnRequest', () => {
  it('Sec-Fetch-Site same-origin пропускается', () => {
    expect(isOwnRequest(h({ 'sec-fetch-site': 'same-origin' }))).toBe(true)
  })
  it('cross-site и same-site отсекаются', () => {
    expect(isOwnRequest(h({ 'sec-fetch-site': 'cross-site', origin: 'https://x.test', host: 'x.test' }))).toBe(false)
    expect(isOwnRequest(h({ 'sec-fetch-site': 'same-site' }))).toBe(false)
  })
  it('без Sec-Fetch-Site: Origin должен совпасть с хостом', () => {
    expect(isOwnRequest(h({ origin: 'https://site.test', host: 'site.test' }))).toBe(true)
    expect(isOwnRequest(h({ origin: 'https://evil.test', host: 'site.test' }))).toBe(false)
  })
  it('ни одного заголовка: отсекается', () => {
    expect(isOwnRequest(h({ host: 'site.test' }))).toBe(false)
    expect(isOwnRequest(h({ origin: 'not a url', host: 'site.test' }))).toBe(false)
  })
})

describe('trackOrderClick', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('отправляет beacon на /api/track/order', () => {
    const sendBeacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon })
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    trackOrderClick()
    expect(sendBeacon).toHaveBeenCalledWith('/api/track/order')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
  it('без sendBeacon идёт fetch с keepalive', () => {
    vi.stubGlobal('navigator', {})
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
    vi.stubGlobal('fetch', fetchSpy)
    trackOrderClick()
    expect(fetchSpy).toHaveBeenCalledWith('/api/track/order', { method: 'POST', keepalive: true })
  })
  it('если beacon вернул false, пробует fetch', () => {
    vi.stubGlobal('navigator', { sendBeacon: () => false })
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
    vi.stubGlobal('fetch', fetchSpy)
    trackOrderClick()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })
  it('ошибки глотаются: исключение и отклонённый fetch не всплывают', async () => {
    vi.stubGlobal('navigator', { sendBeacon: () => { throw new Error('boom') } })
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('net'))))
    expect(() => trackOrderClick()).not.toThrow()
    await new Promise((r) => setTimeout(r, 0))
  })
})
