import { describe, expect, it } from 'vitest'
import { botState, clicksText, noteBlock, toInline } from '@/lib/bot'

const NOW = new Date('2026-12-17T10:00:00Z')
const day = (d: number) => new Date(NOW.getTime() - d * 86_400_000)

describe('toInline', () => {
  it('обычный текст остаётся текстом', () => {
    expect(toInline('купить хлеб')).toEqual([{ type: 'text', text: 'купить хлеб', styles: {} }])
  })
  it('ссылка внутри текста становится ссылкой BlockNote', () => {
    expect(toInline('см. https://example.com/a?b=1 вечером')).toEqual([
      { type: 'text', text: 'см. ', styles: {} },
      { type: 'link', href: 'https://example.com/a?b=1', content: [{ type: 'text', text: 'https://example.com/a?b=1', styles: {} }] },
      { type: 'text', text: ' вечером', styles: {} },
    ])
  })
  it('javascript: и прочие схемы ссылкой не становятся', () => {
    expect(toInline('javascript:alert(1)')).toEqual([{ type: 'text', text: 'javascript:alert(1)', styles: {} }])
  })
})

describe('noteBlock', () => {
  it('paragraph: время Алматы жирным, затем содержимое', () => {
    const b = noteBlock('привет', NOW)
    expect(b).toMatchObject({ type: 'paragraph', children: [] })
    expect(b.content[0]).toEqual({ type: 'text', text: '17.12 15:00 ', styles: { bold: true } })
    expect(b.content[1]).toEqual({ type: 'text', text: 'привет', styles: {} })
  })
})

describe('botState', () => {
  it('без токена: не подключён, даже если update был', () => {
    expect(botState({ hasToken: false, lastUpdateAt: day(1), now: NOW })).toBe('off')
  })
  it('токен и свежий update: подключён', () => {
    expect(botState({ hasToken: true, lastUpdateAt: day(6), now: NOW })).toBe('connected')
  })
  it('update старше 7 дней или не было: нет связи', () => {
    expect(botState({ hasToken: true, lastUpdateAt: day(8), now: NOW })).toBe('lost')
    expect(botState({ hasToken: true, lastUpdateAt: null, now: NOW })).toBe('lost')
  })
})

describe('clicksText', () => {
  it('склоняет «клик»', () => {
    expect(clicksText(1)).toBe('Вчера: 1 клик по «Заказать»')
    expect(clicksText(3)).toBe('Вчера: 3 клика по «Заказать»')
    expect(clicksText(5)).toBe('Вчера: 5 кликов по «Заказать»')
    expect(clicksText(11)).toBe('Вчера: 11 кликов по «Заказать»')
    expect(clicksText(0)).toBe('Вчера: 0 кликов по «Заказать»')
  })
})
