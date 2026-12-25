import { describe, expect, it, vi } from 'vitest'
import { buildOrderLink } from '@/lib/order-link'
import { TG_FALLBACK, resolveTgUsername } from '@/config/site'

describe('buildOrderLink', () => {
  it('кодирует кириллицу и перевод строки', () => {
    expect(buildOrderLink('me', 'Привет\nмир')).toBe(
      'https://t.me/me?text=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82%0A%D0%BC%D0%B8%D1%80',
    )
  })

  it('кодирует знаки, которые ломают query', () => {
    expect(buildOrderLink('me', 'a&b=c #1?')).toBe('https://t.me/me?text=a%26b%3Dc%20%231%3F')
  })
})

describe('resolveTgUsername', () => {
  it('берёт значение из окружения без @ и пробелов', () => {
    expect(resolveTgUsername(' @owner ', 'production')).toBe('owner')
  })

  it('без переменной подставляет заглушку и предупреждает только в dev', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(resolveTgUsername(undefined, 'production')).toBe(TG_FALLBACK)
    expect(warn).not.toHaveBeenCalled()
    expect(resolveTgUsername('', 'development')).toBe(TG_FALLBACK)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
