import { describe, expect, it } from 'vitest'
import { filterByTags, pathOf, sortNodes, type SortableNode } from '@/lib/kb'

const node = (id: string, o: Partial<SortableNode> = {}): SortableNode => ({
  id, parentId: null, title: id, kind: 'page', position: 0,
  createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'), tagIds: [], ...o,
})
const ids = (xs: { id: string }[]) => xs.map((x) => x.id)

describe('sortNodes', () => {
  const list = [
    node('a', { title: 'глава 10', position: 0, createdAt: new Date('2026-01-03'), updatedAt: new Date('2026-01-01') }),
    node('b', { title: 'Глава 2', position: 1, createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-03') }),
    node('f', { title: 'яблоки', kind: 'folder', position: 2, createdAt: new Date('2026-01-02'), updatedAt: new Date('2026-01-02') }),
  ]
  it('вручную: по позиции, папки не поднимаются', () => expect(ids(sortNodes(list, 'manual'))).toEqual(['a', 'b', 'f']))
  it('по названию: без учёта регистра, числа по-человечески, папки выше', () => expect(ids(sortNodes(list, 'title'))).toEqual(['f', 'b', 'a']))
  it('недавно изменённые', () => expect(ids(sortNodes(list, 'updated'))).toEqual(['f', 'b', 'a']))
  it('недавно созданные', () => expect(ids(sortNodes(list, 'created'))).toEqual(['f', 'a', 'b']))
  it('равные позиции: по дате создания; вход не меняется', () => {
    const same = [node('y', { createdAt: new Date('2026-02-02') }), node('x')]
    expect(ids(sortNodes(same, 'manual'))).toEqual(['x', 'y'])
    expect(ids(same)).toEqual(['y', 'x'])
  })
})

describe('фильтр и путь', () => {
  const list = [
    node('f', { kind: 'folder', title: 'Работа', tagIds: ['t1'] }),
    node('p', { parentId: 'f', tagIds: ['t1', 't2'] }),
    node('q', { parentId: 'p' }),
  ]
  it('нужны все выбранные теги', () => {
    expect(ids(filterByTags(list, ['t1']))).toEqual(['f', 'p'])
    expect(ids(filterByTags(list, ['t1', 't2']))).toEqual(['p'])
    expect(filterByTags(list, [])).toEqual([])
  })
  it('путь: предки от корня', () => {
    expect(ids(pathOf(list, 'q'))).toEqual(['f', 'p'])
    expect(pathOf(list, 'f')).toEqual([])
  })
})
