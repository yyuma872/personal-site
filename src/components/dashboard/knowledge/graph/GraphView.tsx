'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import '@/styles/kb-graph.css'
import { pageHref } from '@/lib/kb'
import { buildGraph, degrees, EDGE_KINDS, neighborhood, type EdgeKind, type GraphData, type GraphNode } from '@/lib/kb-graph'
import { getGraph } from '@/server/kb'
import { Dot } from '../Tags'
import { PageGlyph } from '../Tree'
import { createGraph } from './engine'

const EDGE_LABELS: Record<EdgeKind, string> = { link: 'Ссылки', tree: 'Вложенность', tag: 'Теги' }
const low = (s: string) => s.toLocaleLowerCase('ru')

// Граф всей базы или, с center, соседей одной страницы на глубину 1–2.
export function GraphView({ center }: { center: string | null }) {
  const router = useRouter()
  const [data, setData] = useState<GraphData | 'error' | null>(null)
  const [show, setShow] = useState<Record<EdgeKind, boolean>>({ link: true, tree: true, tag: true })
  const [tag, setTag] = useState('')
  const [depth, setDepth] = useState(1)
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const graph = useRef<ReturnType<typeof createGraph>>(null)

  // Из браузера, а не при рендере: сначала доедет автосохранение страницы, с которой пришли.
  useEffect(() => {
    let live = true
    getGraph().then(
      (d) => live && setData(d),
      () => live && setData('error'),
    )
    return () => {
      live = false
    }
  }, [])
  const loaded = data && data !== 'error' ? data : null

  const shown = useMemo(() => {
    if (!loaded) return null
    const all = buildGraph(loaded, show, tag || null)
    if (!center) return all
    const keep = neighborhood(all.edges, center, depth)
    return { nodes: all.nodes.filter((n) => keep.has(n.id)), edges: all.edges.filter((e) => keep.has(e.source) && keep.has(e.target)) }
  }, [loaded, show, tag, center, depth])

  const degree = useMemo(() => degrees(shown?.edges ?? []), [shown])
  const query = low(q.trim())
  const matches = useMemo(() => {
    if (!query || !shown) return null
    const hits = shown.nodes.filter((n) => low(n.label).includes(query))
    hits.sort((a, b) => Number(low(b.label).startsWith(query)) - Number(low(a.label).startsWith(query)))
    return new Set(hits.map((n) => n.id))
  }, [shown, query])
  const picked = shown?.nodes.find((n) => n.id === selected) ?? null
  const centerNode = center ? loaded?.pages.find((p) => p.id === center) : undefined

  const open = (n: GraphNode) => {
    if (n.kind === 'tag') {
      setTag((t) => (t === n.id ? '' : n.id))
      setSelected(null)
    } else router.push(pageHref(n.id))
  }
  const openRef = useRef(open)
  useEffect(() => {
    openRef.current = open
  })

  const ready = !!shown
  useEffect(() => {
    if (!ready) return
    const g = createGraph(canvas.current!, { open: (n) => openRef.current(n), select: setSelected })
    graph.current = g
    return () => {
      g.destroy()
      graph.current = null
    }
  }, [ready])
  useEffect(() => {
    if (shown) graph.current?.setData(shown.nodes, shown.edges)
  }, [shown])
  useEffect(() => {
    graph.current?.setHighlight({ selected: picked?.id ?? null, center, matches })
  }, [shown, picked, center, matches])

  const search = (value: string) => {
    setQ(value)
    const v = low(value.trim())
    const hits = v ? (shown?.nodes ?? []).filter((n) => low(n.label).includes(v)) : []
    const first = hits.find((n) => low(n.label).startsWith(v)) ?? hits[0]
    setSelected(first?.id ?? null)
    if (first) graph.current?.focus(first.id)
    else if (!v) graph.current?.refit()
  }

  const listed = shown ? [...shown.nodes].sort((a, b) => a.label.localeCompare(b.label, 'ru', { numeric: true })) : []

  return (
    <div className="kb-graph" data-graph="" data-local={center ? '' : undefined}>
      <header className="page-head">
        <div>
          <p className="label">База знаний</p>
          <h1 className="page-title">
            {center ? 'Связи ' : 'Граф '}
            <em className="hl">{center ? 'страницы' : 'связей'}</em>
          </h1>
          {centerNode && (
            <p className="g-sub">
              <Link href={pageHref(centerNode.id)}>{centerNode.title}</Link>
              <span aria-hidden="true"> · </span>
              <Link href="/dashboard/knowledge/graph">Весь граф</Link>
            </p>
          )}
        </div>
      </header>

      <div className="g-tools">
        <input
          type="search"
          className="g-search"
          value={q}
          maxLength={200}
          placeholder="Найти узел"
          aria-label="Найти узел"
          autoComplete="off"
          enterKeyHint="go"
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && picked) open(picked)
          }}
        />
        {!!loaded?.tags.length && (
          <select className="g-select" aria-label="Фильтр по тегу" value={tag} onChange={(e) => { setTag(e.target.value); setSelected(null) }}>
            <option value="">Все теги</option>
            {loaded.tags.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        )}
        <div className="g-group" role="group" aria-label="Какие связи показывать">
          {EDGE_KINDS.map((k) => (
            <button key={k} type="button" className="g-toggle" data-edge={k} aria-pressed={show[k]} onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))}>
              <i aria-hidden="true" />
              {EDGE_LABELS[k]}
            </button>
          ))}
        </div>
        {center && (
          <div className="g-group" role="group" aria-label="Глубина">
            {[1, 2].map((d) => (
              <button key={d} type="button" className="g-toggle" aria-pressed={depth === d} onClick={() => setDepth(d)}>
                {d === 1 ? 'Соседи' : 'И их соседи'}
              </button>
            ))}
          </div>
        )}
      </div>

      {data === 'error' && <p className="kb-none" role="alert">Не получилось загрузить граф. Обновите страницу.</p>}
      <div className="g-stage" aria-busy={!data}>
        {shown && (
          <canvas ref={canvas} role="img" aria-label={`Граф: узлов ${shown.nodes.length}, связей ${shown.edges.length}. Те же узлы списком под графом.`} data-nodes={shown.nodes.length} data-edges={shown.edges.length} />
        )}
        {shown && !shown.nodes.length && <p className="g-empty">{tag ? 'С этим тегом ничего нет.' : 'Пока пусто: создайте страницу и свяжите её с другой через [[.'}</p>}
        {!!shown?.nodes.length && (
          <div className="g-zoom" role="group" aria-label="Масштаб">
            <button type="button" aria-label="Приблизить" onClick={() => graph.current?.zoom(1.4)}>+</button>
            <button type="button" aria-label="Отдалить" onClick={() => graph.current?.zoom(1 / 1.4)}>−</button>
            <button type="button" aria-label="Показать всё" onClick={() => graph.current?.refit()}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 7V3.5H7M13 3.5h3.5V7M16.5 13v3.5H13M7 16.5H3.5V13" /></svg>
            </button>
          </div>
        )}
        {picked && (
          <div className="g-picked" data-graph-picked="">
            <span>
              <b>{picked.label}</b>
              <small>связей: {degree.get(picked.id) ?? 0}</small>
            </span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => open(picked)}>
              {picked.kind === 'tag' ? (tag === picked.id ? 'Все теги' : 'Только этот тег') : 'Открыть'}
            </button>
          </div>
        )}
      </div>

      {!!listed.length && (
        <details className="g-list" data-graph-list="">
          <summary>Список узлов: {listed.length}</summary>
          <ul>
            {listed.map((n) => {
              const inner = (
                <>
                  {n.kind === 'tag' ? <Dot color={n.color!} /> : <PageGlyph icon={loaded!.pages.find((p) => p.id === n.id)?.icon ?? null} kind={n.kind} />}
                  <span>{n.kind === 'tag' ? `Тег «${n.label}»` : n.label}</span>
                  <small>связей: {degree.get(n.id) ?? 0}</small>
                </>
              )
              return (
                <li key={n.id} data-graph-node={n.id}>
                  {n.kind === 'tag' ? (
                    <button type="button" aria-pressed={tag === n.id} onClick={() => open(n)}>{inner}</button>
                  ) : (
                    <Link href={pageHref(n.id)} prefetch={false}>{inner}</Link>
                  )}
                </li>
              )
            })}
          </ul>
        </details>
      )}
    </div>
  )
}
