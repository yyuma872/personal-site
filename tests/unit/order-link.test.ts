import { describe, expect, it, vi } from 'vitest'
import { buildOrderLink, trackOrderClick } from '@/lib/order-link'
import { TG_FALLBACK, resolveTgUsername } from '@/config/site'
import { isTucked } from '@/components/shell/capsule-tuck'

describe('buildOrderLink', () => {
  it('кодирует кириллицу и перевод строки', () => {
    expect(buildOrderLink('me', 'Привет\nмир')).toBe(
      'https://t.me/me?text=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82%0A%D0%BC%D0%B8%D1%80',
    )
  })

  it('кодирует знаки, которые ломают query', () => {
    expect(buildOrderLink('me', 'a&b=c #1?')).toBe('https://t.me/me?text=a%26b%3Dc%20%231%3F')
  })

  it('trackOrderClick пока ничего не отправляет в сеть', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    expect(trackOrderClick()).toBeUndefined()
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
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

describe('isTucked: капсула уступает CTA', () => {
  const h = 844
  const r = (top: number, bottom: number) => ({ top, bottom, height: bottom - top })

  it('CTA в нижних 88px экрана: капсула уходит', () => {
    expect(isTucked([r(h - 100, h - 48)], h)).toBe(true)
    expect(isTucked([r(h - 20, h + 32)], h)).toBe(true)
  })

  it('CTA выше зоны или под экраном: капсула на месте', () => {
    expect(isTucked([r(100, 152)], h)).toBe(false)
    expect(isTucked([r(h - 200, h - 89)], h)).toBe(false)
    expect(isTucked([r(h + 10, h + 62)], h)).toBe(false)
  })

  it('скрытый элемент нулевой высоты не считается', () => {
    expect(isTucked([{ top: h - 40, bottom: h - 40, height: 0 }], h)).toBe(false)
  })
})
