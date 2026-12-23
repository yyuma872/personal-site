import { describe, expect, it } from 'vitest'
import { orderHref, parseOrderUrl, parseTelegramUsername, readFavicon, readOrderLink, faviconUrl, faviconKey } from '@/lib/site-settings'

describe('parseTelegramUsername', () => {
  it.each(['name_1', '@name_1', 't.me/name_1', 'https://t.me/name_1', '  @name_1  ', 'https://t.me/name_1/'])('%s → name_1', (v) => {
    expect(parseTelegramUsername(v)).toBe('name_1')
  })
  it.each(['', 'abc', '1name', 'name-1', 'a'.repeat(33), 'https://evil.com/name', 't.me/name?start=1', 'http://t.me/name', '@@name', 'имя_тут'])(
    'отклоняет %j',
    (v) => expect(parseTelegramUsername(v)).toBeNull(),
  )
})

describe('parseOrderUrl', () => {
  it('принимает https и возвращает нормализованный адрес', () => {
    expect(parseOrderUrl(' https://forms.example.com/order?x=1 ')).toBe('https://forms.example.com/order?x=1')
  })
  it.each(['', 'http://example.com', 'javascript:alert(1)', 'data:text/html,x', 'https://user:pass@example.com', 'https://user@example.com', 'example.com', `https://example.com/${'a'.repeat(500)}`])(
    'отклоняет %j',
    (v) => expect(parseOrderUrl(v)).toBeNull(),
  )
})

describe('readOrderLink: значение из БД проверяется, мусор = по умолчанию', () => {
  it('принимает обе формы', () => {
    expect(readOrderLink({ kind: 'telegram', username: 'name_1' })).toEqual({ kind: 'telegram', username: 'name_1' })
    expect(readOrderLink({ kind: 'url', url: 'https://example.com/' })).toEqual({ kind: 'url', url: 'https://example.com/' })
  })
  it.each([null, undefined, 'x', 5, {}, { kind: 'url', url: 'javascript:alert(1)' }, { kind: 'telegram', username: 'a b' }, { kind: 'telegram' }, { kind: 'mail', url: 'https://a.example' }])(
    '%j → null',
    (v) => expect(readOrderLink(v)).toBeNull(),
  )
})

describe('orderHref', () => {
  it('telegram: подставляет текст заказа', () => {
    expect(orderHref({ kind: 'telegram', username: 'name_1' }, 'Привет мир', 'def')).toBe(`https://t.me/name_1?text=${encodeURIComponent('Привет мир')}`)
  })
  it('url: адрес как есть', () => {
    expect(orderHref({ kind: 'url', url: 'https://example.com/f?a=1' }, 'Привет', 'def')).toBe('https://example.com/f?a=1')
  })
  it('без настройки: username из окружения', () => {
    expect(orderHref(null, 'x', 'def')).toBe('https://t.me/def?text=x')
  })
})

describe('favicon', () => {
  const id = '0d6a5b8e-0000-4000-8000-000000000000'
  it('читает только uuid', () => {
    expect(readFavicon({ id })).toBe(id)
    for (const v of [null, {}, { id: '../x' }, { id: 5 }, id]) expect(readFavicon(v)).toBeNull()
  })
  it('адрес и ключ только для своих имён файлов', () => {
    expect(faviconUrl(id, 64)).toBe(`/media/site/${id}-64.png`)
    expect(faviconKey(`${id}-180.png`)).toBe(`public/site/${id}-180.png`)
    for (const f of [`${id}-32.png`, `${id}-64.svg`, '..', `x/${id}-64.png`, 'a.png']) expect(faviconKey(f)).toBeNull()
  })
})
