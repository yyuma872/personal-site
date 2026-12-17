import { describe, expect, it } from 'vitest'
import { defaultCover, mediaKeyFromPath, sniffImage, workInput, MAX_IMAGE_BYTES } from '@/lib/works'
import { safeWorks } from '@/content/works'
import { SEED_WORKS } from '@/content/works-seed'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 ')])

describe('sniffImage', () => {
  it('узнаёт PNG, JPG и WebP по сигнатуре', () => {
    expect(sniffImage(PNG)).toEqual({ mime: 'image/png', ext: 'png' })
    expect(sniffImage(JPG)).toEqual({ mime: 'image/jpeg', ext: 'jpg' })
    expect(sniffImage(WEBP)).toEqual({ mime: 'image/webp', ext: 'webp' })
  })
  it('отклоняет GIF, SVG, PDF, RIFF без WEBP и пустой файл', () => {
    for (const b of [Buffer.from('GIF89a....'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.from('%PDF-1.7'), Buffer.from('RIFF\0\0\0\0WAVEfmt '), Buffer.alloc(0)]) {
      expect(sniffImage(b)).toBeNull()
    }
  })
  it('лимит 4 МБ', () => expect(MAX_IMAGE_BYTES).toBe(4 * 1024 * 1024))
})

const valid = {
  title: { ru: 'Сайт', en: 'Site' },
  summary: { ru: 'Описание', en: 'Summary' },
  type: 'web',
  year: 2026,
  stack: ['Next.js', ' React '],
  link: 'https://example.com/a',
  showOnSite: true,
}

describe('workInput', () => {
  it('принимает корректную работу и обрезает пробелы', () => {
    const r = workInput.parse(valid)
    expect(r.stack).toEqual(['Next.js', 'React'])
  })
  it('пустая ссылка становится null', () => {
    expect(workInput.parse({ ...valid, link: '  ' }).link).toBeNull()
    expect(workInput.parse({ ...valid, link: undefined }).link).toBeNull()
    expect(workInput.parse({ ...valid, link: null }).link).toBeNull() // повторный разбор уже разобранного ввода
  })
  it.each(['javascript:alert(1)', 'ftp://x.y', 'not a url', 'data:text/html,hi'])('отклоняет ссылку %s', (link) => {
    expect(workInput.safeParse({ ...valid, link }).success).toBe(false)
  })
  it('отклоняет пустое название, длинный текст, чужой тип и странный год', () => {
    expect(workInput.safeParse({ ...valid, title: { ru: ' ', en: 'x' } }).success).toBe(false)
    expect(workInput.safeParse({ ...valid, summary: { ru: 'x'.repeat(281), en: 'x' } }).success).toBe(false)
    expect(workInput.safeParse({ ...valid, type: 'game' }).success).toBe(false)
    expect(workInput.safeParse({ ...valid, year: 1850 }).success).toBe(false)
    expect(workInput.safeParse({ ...valid, stack: Array(13).fill('a') }).success).toBe(false)
  })
})

describe('defaultCover', () => {
  it('по типу даёт обложку-заглушку, которую умеет рисовать сайт', () => {
    expect(defaultCover('web')).toBe('site-0')
    expect(defaultCover('bot')).toBe('chat-0')
    expect(defaultCover('app')).toBe('app-0')
    expect(defaultCover('panel')).toBe('panel-0')
  })
})

describe('mediaKeyFromPath', () => {
  it('собирает ключ только в префиксе public/works/', () => {
    expect(mediaKeyFromPath(['w1', 'a1b2.png'])).toBe('public/works/w1/a1b2.png')
    expect(mediaKeyFromPath(['0c9e3a2e-1111-4222-8333-444455556666', '0c9e3a2e-1111-4222-8333-444455556666.webp'])).toMatch(/^public\/works\//)
  })
  it.each([
    [['..', 'a.png']],
    [['w1', '..']],
    [['w1', '..', 'a.png']],
    [['w1']],
    [['w1', 'a.svg']],
    [['w1', 'a.png', 'b.png']],
    [['W1', 'a.png']],
    [['w1', 'a.PNG']],
    [['w1', '.png']],
    [['w1%2f..', 'a.png']],
    [['', 'a.png']],
  ])('отклоняет %j', (parts) => expect(mediaKeyFromPath(parts)).toBeNull())
})

describe('safeWorks', () => {
  it('при ошибке БД отдаёт пустой список, а не падает', async () => {
    await expect(safeWorks(async () => { throw new Error('ECONNREFUSED') })).resolves.toEqual([])
  })
  it('отдаёт только showOnSite и сохраняет порядок', async () => {
    const [a, b, c] = SEED_WORKS
    const list = await safeWorks(async () => [a, { ...b, showOnSite: false }, c])
    expect(list.map((w) => w.id)).toEqual([a.id, c.id])
  })
})

describe('заглушки для seed', () => {
  it('10 работ w1…w10, id уникальны, тексты на ru и en, есть panel', () => {
    expect(SEED_WORKS.map((w) => w.id)).toEqual(Array.from({ length: 10 }, (_, i) => `w${i + 1}`))
    for (const w of SEED_WORKS) {
      expect(w.title.ru && w.title.en && w.summary.ru && w.summary.en).toBeTruthy()
    }
    expect(SEED_WORKS.some((w) => w.type === 'panel')).toBe(true)
    expect(SEED_WORKS.slice(0, 3).map((w) => w.type)).toEqual(['web', 'bot', 'app'])
  })
})
