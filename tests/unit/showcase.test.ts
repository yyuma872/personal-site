import { describe, expect, it } from 'vitest'
import { artFor, withArt } from '@/components/portfolio/types'
import { fitFigure } from '@/components/pages/engine/fit'
import { orderMessage } from '@/lib/order-link'

describe('рисунок обложки по типу и порядку', () => {
  it('идёт по кругу внутри своего типа, как в макете', () => {
    expect([0, 1, 2, 3].map((n) => artFor('web', n))).toEqual(['landing', 'card', 'shop', 'landing'])
    expect([0, 1, 2].map((n) => artFor('bot', n))).toEqual(['bot', 'bell', 'faq'])
    expect([0, 1, 2].map((n) => artFor('app', n))).toEqual(['booking', 'cart', 'cabinet'])
    expect(artFor('panel', 5)).toBe('panel')
  })
  it('считает порядок отдельно для каждого типа', () => {
    const list = withArt([{ type: 'web' }, { type: 'bot' }, { type: 'web' }, { type: 'app' }, { type: 'bot' }])
    expect(list.map((w) => w.art)).toEqual(['landing', 'bot', 'card', 'booking', 'bell'])
  })
  it('пустой список', () => expect(withArt([])).toEqual([]))
})

describe('фигура не ложится под заголовок', () => {
  const box = { x: 100, y: 200, width: 300, height: 200 }
  it('в свободном месте остаётся как в макете', () => {
    expect(fitFigure(box, { top: 100, bottom: 500 })).toEqual(box)
  })
  it('сдвигается вниз и сжимается, когда заголовок длинный; центр по горизонтали тот же', () => {
    const fit = fitFigure(box, { top: 300, bottom: 400 })!
    expect(fit.y).toBeGreaterThanOrEqual(300)
    expect(fit.y + fit.height).toBeLessThanOrEqual(400)
    expect(fit.width / fit.height).toBeCloseTo(1.5)
    expect(fit.x + fit.width / 2).toBeCloseTo(250)
  })
  it('поднимается, когда низ занят', () => {
    expect(fitFigure(box, { top: 0, bottom: 300 })).toEqual({ ...box, y: 100 })
  })
  it('если места нет, фигуры нет', () => expect(fitFigure(box, { top: 300, bottom: 320 })).toBeNull())
})

describe('готовое сообщение для Telegram', () => {
  const labels = { intro: 'Здравствуйте!', kind: 'Что нужно', name: 'Имя', task: 'Задача' }
  it('что нужно, имя, задача', () => {
    expect(orderMessage(labels, { kind: 'Бот', name: ' Айдана ', task: 'Запись\nклиентов' })).toBe('Здравствуйте!\nЧто нужно: Бот\nИмя: Айдана\nЗадача: Запись\nклиентов')
  })
  it('пустая задача не оставляет пустую строку', () => {
    expect(orderMessage(labels, { kind: 'Сайт', name: 'A', task: '  ' })).toBe('Здравствуйте!\nЧто нужно: Сайт\nИмя: A')
  })
})
