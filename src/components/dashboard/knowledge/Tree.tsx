'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createPage, movePage } from '@/server/kb'
import { sortNodes, type PageKind } from '@/lib/kb'
import { IconChevron, IconDoc, IconFolder, IconLock, IconMore, IconPlus } from './icons'
import { DEFAULT_TITLE, useKb, type KbNode } from './kb-context'
import { TreeMenu } from './TreeMenu'

// Создаёт страницу или папку и открывает её. Общий для дерева, экрана папки, пустого экрана и пункта «Страница» в редакторе.
export function useNewPage() {
  const { addNode } = useKb()
  const router = useRouter()
  return async (parentId: string | null, open = true, kind: 'page' | 'folder' = 'page') => {
    const { id, parentId: parent, title, icon, position, createdAt, updatedAt, tagIds } = await createPage({ parentId, kind })
    const row = { id, parentId: parent, title, icon, position, kind, createdAt, updatedAt, tagIds }
    addNode(row)
    if (open) router.push(`/dashboard/knowledge/${id}`)
    return row
  }
}

export function NewPageButton({ className = 'btn btn-primary', kind = 'page', parentId = null }: { className?: string; kind?: 'page' | 'folder'; parentId?: string | null }) {
  const newPage = useNewPage()
  const [busy, setBusy] = useState(false)
  return (
    <button type="button" className={className} disabled={busy} data-new-page={kind} onClick={() => { setBusy(true); newPage(parentId, true, kind).finally(() => setBusy(false)) }}>
      {kind === 'folder' ? 'Новая папка' : 'Новая страница'}
    </button>
  )
}

export function PageGlyph({ icon, kind = 'page', size = 16 }: { icon: string | null; kind?: PageKind; size?: number }) {
  if (icon) return <span className="t-emoji" aria-hidden="true">{icon}</span>
  if (kind === 'secret') return <IconLock size={size} />
  return kind === 'folder' ? <IconFolder size={size} /> : <IconDoc size={size} />
}

// Меню «Страница / Папка / Защищённая запись» для корня и любого узла.
export function CreateMenu({ parentId, label, onCreated }: { parentId: string | null; label: string; onCreated: () => void }) {
  const newPage = useNewPage()
  const { setSecretParent } = useKb()
  const add = (kind: 'page' | 'folder') => newPage(parentId, true, kind).then(onCreated)
  return (
    <TreeMenu label={label} menuLabel="Что создать" className="t-add" data-tree-new="" items={[{ label: 'Страница', onSelect: () => add('page') }, { label: 'Папка', onSelect: () => add('folder') }, { label: 'Защищённая запись', onSelect: () => { onCreated(); setSecretParent(parentId) } }]}>
      <IconPlus size={14} />
    </TreeMenu>
  )
}

// Меню узла: «Переместить в…» открывает выбор родителя, «Выше» и «Ниже» двигают среди соседей (только в ручном порядке).
function NodeMenu({ node, siblings, onMove }: { node: KbNode; siblings: KbNode[]; onMove: () => void }) {
  const { reload, sort } = useKb()
  const at = siblings.findIndex((s) => s.id === node.id)
  const shift = async (to: number) => {
    try {
      await movePage({ id: node.id, parentId: node.parentId, position: to })
    } finally {
      await reload()
    }
  }
  const items = [{ label: 'Переместить в…', onSelect: onMove }]
  const order = [
    { label: 'Выше', disabled: at <= 0, onSelect: () => shift(at - 1) },
    { label: 'Ниже', disabled: at < 0 || at >= siblings.length - 1, onSelect: () => shift(at + 1) },
  ]
  return (
    <TreeMenu label={`Меню «${node.title}»`} menuLabel="Действия" className="t-add t-more" data-page-menu="" items={sort === 'manual' ? [...items, ...order] : items}>
      <IconMore size={14} />
    </TreeMenu>
  )
}

// Выбор нового родителя: корень и все узлы, кроме самого и его потомков (сервер всё равно отклонит цикл).
function MoveDialog({ node, onClose }: { node: KbNode | null; onClose: () => void }) {
  const { nodes, childrenOf, descendants, reload } = useKb()
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (node) ref.current?.showModal()
    else ref.current?.close()
  }, [node])
  const targets = useMemo(() => {
    if (!node) return []
    const banned = new Set([node.id, ...descendants(node.id).map((d) => d.id)])
    const out: { n: KbNode; depth: number }[] = []
    const walk = (pid: string | null, depth: number) => {
      for (const n of childrenOf(pid)) {
        if (banned.has(n.id) || n.kind === 'secret') continue
        out.push({ n, depth })
        walk(n.id, depth + 1)
      }
    }
    walk(null, 0)
    return out
  }, [node, childrenOf, descendants])
  const go = async (parentId: string | null) => {
    if (!node) return
    setError(false)
    try {
      const end = nodes.filter((x) => x.parentId === parentId && x.id !== node.id).length
      await movePage({ id: node.id, parentId, position: end })
      await reload()
      onClose()
    } catch {
      setError(true)
    }
  }
  return (
    <dialog ref={ref} className="kb-confirm kb-move" aria-labelledby="kb-move-title" onClose={onClose} data-move-dialog="">
      {node && (
        <>
          <h2 id="kb-move-title">Переместить «{node.title || DEFAULT_TITLE}»</h2>
          {error && <p role="alert" style={{ color: 'var(--danger)' }}>Не получилось переместить.</p>}
          <ul className="move-list">
            <li>
              <button type="button" disabled={node.parentId === null} onClick={() => go(null)} data-move-target="root">В корень</button>
            </li>
            {targets.map(({ n, depth }) => (
              <li key={n.id}>
                <button type="button" style={{ paddingLeft: 12 + depth * 16 }} disabled={n.id === node.parentId} onClick={() => go(n.id)} data-move-target={n.id}>
                  <PageGlyph icon={n.icon} kind={n.kind} size={15} />
                  <span>{n.title || DEFAULT_TITLE}</span>
                </button>
              </li>
            ))}
          </ul>
          <form method="dialog">
            <button type="submit" className="btn btn-secondary btn-sm">Отмена</button>
          </form>
        </>
      )}
    </dialog>
  )
}

const FINE = '(hover: hover) and (pointer: fine)'
const usePointerFine = () =>
  useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(FINE)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia(FINE).matches,
    () => false,
  )

type Zone = 'before' | 'inside' | 'after'
type Over = { id: string | null; zone: Zone }
const END = 100_000 // сервер прижимает позицию к концу списка

export function Tree({ onNavigate }: { onNavigate: () => void }) {
  const { nodes, childrenOf, descendants, reload, sort } = useKb()
  const params = useParams<{ id?: string }>()
  const current = params.id ?? null
  const [closed, setClosed] = useState<Set<string>>(new Set())
  // Только id: копия узла пережила бы блокировку сейфа вместе с настоящим названием.
  const [movingId, setMovingId] = useState<string | null>(null)
  const moving = nodes.find((n) => n.id === movingId) ?? null
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<Over | null>(null)
  const [failed, setFailed] = useState(false)
  const fine = usePointerFine()

  const toggle = (id: string) => setClosed((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const expand = (id: string) => setClosed((c) => { if (!c.has(id)) return c; const n = new Set(c); n.delete(id); return n })

  const end = () => { setDrag(null); setOver(null) }
  // Середина строки — внутрь; верхний и нижний край — порядок (только в ручной сортировке).
  const zoneOf = (e: DragEvent): Zone => {
    if (sort !== 'manual') return 'inside'
    const r = e.currentTarget.getBoundingClientRect()
    const y = (e.clientY - r.top) / r.height
    return y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside'
  }
  const banned = (target: string) => !drag || target === drag || descendants(drag).some((d) => d.id === target)
  // Внутри защищённой записи страниц не бывает: они хранились бы открыто.
  const isSecret = (id: string) => nodes.some((n) => n.id === id && n.kind === 'secret')
  const overRow = (e: DragEvent, id: string) => {
    if (banned(id)) return setOver(null)
    const zone = zoneOf(e)
    if (zone === 'inside' && isSecret(id)) return setOver(null)
    e.preventDefault()
    if (over?.id !== id || over.zone !== zone) setOver({ id, zone })
  }
  const drop = async (parentId: string | null, position: number) => {
    const id = drag
    end()
    if (!id) return
    setFailed(false)
    try {
      await movePage({ id, parentId, position })
      if (parentId) expand(parentId)
    } catch {
      setFailed(true)
    }
    await reload()
  }
  const dropRow = (e: DragEvent, n: KbNode) => {
    e.preventDefault()
    if (banned(n.id)) return end()
    const zone = zoneOf(e)
    if (zone === 'inside') return n.kind === 'secret' ? end() : void drop(n.id, END)
    // Позиция считается среди соседей без переносимого — так же, как на сервере.
    const siblings = sortNodes(nodes.filter((x) => x.parentId === n.parentId && x.id !== drag), 'manual')
    void drop(n.parentId, siblings.findIndex((s) => s.id === n.id) + (zone === 'after' ? 1 : 0))
  }

  const list = (pid: string | null) => {
    const kids = childrenOf(pid)
    if (!kids.length) return null
    return (
      <ul>
        {kids.map((n) => {
          const has = childrenOf(n.id).length > 0
          const open = !closed.has(n.id)
          const mark = over?.id === n.id ? ` drop-${over.zone}` : ''
          return (
            <li key={n.id} data-tree-node={n.id} data-kind={n.kind}>
              <div
                className={'t-row' + (n.id === current ? ' is-current' : '') + (drag === n.id ? ' is-dragged' : '') + mark}
                draggable={fine}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('application/x-kb-page', n.id)
                  setDrag(n.id)
                }}
                onDragEnd={end}
                onDragOver={(e) => overRow(e, n.id)}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null) }}
                onDrop={(e) => dropRow(e, n)}
              >
                {has ? (
                  <button type="button" className="t-chev" aria-expanded={open} aria-label={`${open ? 'Свернуть' : 'Развернуть'} «${n.title}»`} onClick={() => toggle(n.id)}>
                    <IconChevron />
                  </button>
                ) : (
                  <span className="t-chev" aria-hidden="true" style={{ pointerEvents: 'none' }} />
                )}
                <Link className="t-link" draggable={false} href={`/dashboard/knowledge/${n.id}`} aria-current={n.id === current ? 'page' : undefined} onClick={() => { if (n.kind === 'folder') expand(n.id); onNavigate() }}>
                  <PageGlyph icon={n.icon} kind={n.kind} />
                  <span>{n.title || DEFAULT_TITLE}</span>
                </Link>
                {n.kind !== 'secret' && <CreateMenu parentId={n.id} label={`Создать внутри «${n.title}»`} onCreated={() => { expand(n.id); onNavigate() }} />}
                <NodeMenu node={n} siblings={kids} onMove={() => setMovingId(n.id)} />
              </div>
              {has && open && list(n.id)}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <nav aria-label="Дерево страниц" data-page-tree="">
      <div className="tree">
        {list(null)}
      </div>
      {drag && (
        <div
          className={'t-root-drop' + (over && over.id === null ? ' is-over' : '')}
          data-drop-root=""
          onDragOver={(e) => { e.preventDefault(); if (over?.id !== null) setOver({ id: null, zone: 'inside' }) }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => { e.preventDefault(); void drop(null, END) }}
        >
          В корень
        </div>
      )}
      {failed && <p className="t-error" role="alert">Не получилось переместить.</p>}
      <MoveDialog key={movingId ?? 'none'} node={moving} onClose={() => setMovingId(null)} />
    </nav>
  )
}
