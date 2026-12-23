import { describe, expect, it } from 'vitest'
import { linkedPageId, SECRET_TITLE } from '@/lib/kb'
import { buildGraph, degrees, neighborhood, type GraphData } from '@/lib/kb-graph'
import { extractPageLinks } from '@/server/kb-text'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const link = (href: string, text = 'x') => ({ type: 'link', href, content: [{ type: 'text', text, styles: {} }] })

describe('ссылки на страницы', () => {
  it('linkedPageId: относительный и полный адрес страницы, прочее — null', () => {
    expect(linkedPageId(`/dashboard/knowledge/${A}`)).toBe(A)
    expect(linkedPageId(`https://site.kz/dashboard/knowledge/${A.toUpperCase()}?x=1#y`)).toBe(A)
    for (const bad of ['/dashboard/knowledge', '/dashboard/knowledge/graph', `/dashboard/knowledge/${A}/x`, `/dashboard/documents/${A}`, 'https://example.com', 5, undefined])
      expect(linkedPageId(bad)).toBeNull()
  })

  it('extractPageLinks: абзацы, вложенные блоки и таблицы; без повторов; простой текст не в счёт', () => {
    const blocks = [
      { type: 'paragraph', content: [{ type: 'text', text: `/dashboard/knowledge/${B}` }, link(`/dashboard/knowledge/${A}`)], children: [{ type: 'paragraph', content: [link(`/dashboard/knowledge/${A}`)] }] },
      { type: 'table', content: { type: 'tableContent', rows: [{ cells: [{ type: 'tableCell', content: [link(`/dashboard/knowledge/${B}`)] }] }] } },
    ]
    expect(extractPageLinks(blocks)).toEqual([A, B])
    expect(extractPageLinks(null)).toEqual([])
    expect(extractPageLinks([null, 5, { content: 'x' }])).toEqual([])
  })
})

const data: GraphData = {
  pages: [
    { id: 'f', kind: 'folder', title: 'Папка', icon: null, parentId: null, tagIds: [] },
    { id: 'a', kind: 'page', title: 'А', icon: null, parentId: 'f', tagIds: ['t'] },
    { id: 'b', kind: 'page', title: 'Б', icon: null, parentId: null, tagIds: [] },
    { id: 's', kind: 'secret', title: 'Настоящее название', icon: null, parentId: 'f', tagIds: ['t'] },
  ],
  links: [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }, { source: 'b', target: 's' }, { source: 'a', target: 'нет' }, { source: 'a', target: 'a' }],
  tags: [{ id: 't', name: 'работа', color: 'red' }, { id: 'u', name: 'пустой', color: 'blue' }],
}
const all = { link: true, tree: true, tag: true }
const ids = (g: { nodes: { id: string }[] }) => g.nodes.map((n) => n.id).sort()
const kinds = (g: { edges: { kind: string; source: string; target: string }[] }) => g.edges.map((e) => `${e.kind}:${e.source}-${e.target}`).sort()

describe('buildGraph', () => {
  it('узлы: страницы, папки и занятые теги; защищённая запись безымянна и без тегов', () => {
    const g = buildGraph(data, all)
    expect(ids(g)).toEqual(['a', 'b', 'f', 's', 't'])
    expect(g.nodes.find((n) => n.id === 's')).toMatchObject({ label: SECRET_TITLE, tagIds: [] })
    expect(g.nodes.find((n) => n.id === 't')).toMatchObject({ kind: 'tag', label: 'работа', color: 'red' })
    expect(JSON.stringify(g)).not.toContain('Настоящее')
  })

  it('рёбра трёх видов; встречные ссылки — одно ребро; на себя и в никуда не бывает', () => {
    expect(kinds(buildGraph(data, all))).toEqual(['link:a-b', 'link:b-s', 'tag:a-t', 'tree:f-a', 'tree:f-s'])
  })

  it('каждый вид выключается; без тегов нет и узлов тегов', () => {
    const g = buildGraph(data, { link: true, tree: false, tag: false })
    expect(kinds(g)).toEqual(['link:a-b', 'link:b-s'])
    expect(ids(g)).toEqual(['a', 'b', 'f', 's'])
    expect(kinds(buildGraph(data, { link: false, tree: true, tag: false }))).toEqual(['tree:f-a', 'tree:f-s'])
  })

  it('фильтр по тегу оставляет помеченные страницы и сам тег', () => {
    const g = buildGraph(data, all, 't')
    expect(ids(g)).toEqual(['a', 't'])
    expect(kinds(g)).toEqual(['tag:a-t'])
  })

  it('degrees и neighborhood', () => {
    const g = buildGraph(data, all)
    expect(degrees(g.edges).get('a')).toBe(3)
    expect([...neighborhood(g.edges, 'b', 1)].sort()).toEqual(['a', 'b', 's'])
    expect([...neighborhood(g.edges, 'b', 2)].sort()).toEqual(['a', 'b', 'f', 's', 't'])
    expect([...neighborhood(g.edges, 'нет', 2)]).toEqual(['нет'])
  })
})
