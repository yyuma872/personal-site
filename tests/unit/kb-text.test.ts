import { describe, expect, it } from 'vitest'
import { extractPlain, fileSlug } from '@/server/kb-text'

describe('extractPlain', () => {
  it('собирает текст из paragraph, heading, checkListItem, codeBlock и вложенных children', () => {
    const blocks = [
      { id: '1', type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: 'Запуск', styles: {} }], children: [] },
      {
        id: '2',
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Проверить ', styles: { bold: true } },
          { type: 'link', href: 'https://example.com', content: [{ type: 'text', text: 'ссылку', styles: {} }] },
        ],
        children: [
          { id: '3', type: 'checkListItem', props: { checked: false }, content: [{ type: 'text', text: 'Домен', styles: {} }], children: [] },
        ],
      },
      { id: '4', type: 'codeBlock', props: { language: 'js' }, content: [{ type: 'text', text: 'npm run build', styles: {} }], children: [] },
      { id: '5', type: 'image', props: { url: '/kb/x.webp' }, children: [] },
    ]
    expect(extractPlain(blocks)).toBe('Запуск\nПроверить ссылку\nДомен\nnpm run build')
  })

  it('не падает на мусоре и пустом вводе', () => {
    expect(extractPlain([])).toBe('')
    expect(extractPlain(null)).toBe('')
    expect(extractPlain([{ content: 'строка' }, 5, null, { children: 'x' }])).toBe('')
  })
})

describe('fileSlug', () => {
  it('буквы любого алфавита, остальное в дефис', () => {
    expect(fileSlug('Чек-лист запуска!')).toBe('чек-лист-запуска')
    expect(fileSlug('  Hello,  World  ')).toBe('hello-world')
  })
  it('пустое и длинное', () => {
    expect(fileSlug('???')).toBe('page')
    expect(fileSlug('а'.repeat(200))).toHaveLength(80)
  })
})
