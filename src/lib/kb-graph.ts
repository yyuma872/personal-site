// Модель графа базы знаний: из данных сервера в узлы и рёбра. Чистые функции, без d3 и DOM.
import { SECRET_TITLE, type PageKind, type Tag, type TagColor } from './kb'

export type GraphPage = { id: string; kind: PageKind; title: string; icon: string | null; parentId: string | null; tagIds: string[] }
export type GraphData = { pages: GraphPage[]; links: { source: string; target: string }[]; tags: Tag[] }

export const EDGE_KINDS = ['link', 'tree', 'tag'] as const
export type EdgeKind = (typeof EDGE_KINDS)[number]
export type GraphEdge = { source: string; target: string; kind: EdgeKind }
export type GraphNode = { id: string; kind: PageKind | 'tag'; label: string; color?: TagColor; tagIds: string[] }

// Узлы тегов есть, только когда включены их связи и тег кем-то занят. Фильтр по тегу оставляет помеченные им страницы и сам тег.
export function buildGraph(data: GraphData, show: Record<EdgeKind, boolean>, tagFilter: string | null = null): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = data.pages
    .map((p): GraphNode => {
      // Название и теги защищённой записи не берём, что бы ни пришло.
      const secret = p.kind === 'secret'
      return { id: p.id, kind: p.kind, label: secret ? SECRET_TITLE : p.title || 'Без названия', tagIds: secret ? [] : p.tagIds }
    })
    .filter((n) => !tagFilter || n.tagIds.includes(tagFilter))
  const ids = new Set(nodes.map((n) => n.id))
  const edges: GraphEdge[] = []
  const seen = new Set<string>()
  const add = (kind: EdgeKind, source: string, target: string) => {
    const key = `${kind}:${source < target ? `${source} ${target}` : `${target} ${source}`}`
    if (source === target || !ids.has(source) || !ids.has(target) || seen.has(key)) return
    seen.add(key)
    edges.push({ source, target, kind })
  }
  if (show.tag) {
    for (const t of data.tags) {
      if (tagFilter && t.id !== tagFilter) continue
      const tagged = nodes.filter((n) => n.tagIds.includes(t.id))
      if (!tagged.length) continue
      nodes.push({ id: t.id, kind: 'tag', label: t.name, color: t.color, tagIds: [] })
      ids.add(t.id)
      for (const n of tagged) add('tag', n.id, t.id)
    }
  }
  if (show.tree) for (const p of data.pages) if (p.parentId) add('tree', p.parentId, p.id)
  if (show.link) for (const l of data.links) add('link', l.source, l.target)
  return { nodes, edges }
}

/** Число связей узла. */
export function degrees(edges: GraphEdge[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const e of edges) for (const id of [e.source, e.target]) out.set(id, (out.get(id) ?? 0) + 1)
  return out
}

/** Сам узел и соседи на заданную глубину. */
export function neighborhood(edges: GraphEdge[], id: string, depth: number): Set<string> {
  const near = new Map<string, string[]>()
  for (const { source, target } of edges) {
    near.set(source, [...(near.get(source) ?? []), target])
    near.set(target, [...(near.get(target) ?? []), source])
  }
  const seen = new Set([id])
  let front = [id]
  for (let d = 0; d < depth; d++) {
    front = front.flatMap((n) => near.get(n) ?? []).filter((n) => !seen.has(n) && seen.add(n))
  }
  return seen
}
