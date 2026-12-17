'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createPage, movePage } from '@/server/kb'
import { IconChevron, IconDoc, IconMore, IconPlus } from './icons'
import { DEFAULT_TITLE, useKb, type KbNode } from './kb-context'
import { usePopover } from './usePopover'

// Создаёт страницу и открывает её. Общий для дерева, пустого экрана и пункта «Страница» в редакторе.
export function useNewPage() {
  const { addNode } = useKb()
  const router = useRouter()
  return async (parentId: string | null, open = true) => {
    const row = await createPage({ parentId })
    addNode({ id: row.id, parentId: row.parentId, title: row.title, icon: row.icon, position: row.position })
    if (open) router.push(`/dashboard/knowledge/${row.id}`)
    return row
  }
}

export function NewPageButton({ className = 'btn btn-primary', children = 'Новая страница' }: { className?: string; children?: string }) {
  const newPage = useNewPage()
  const [busy, setBusy] = useState(false)
  return (
    <button type="button" className={className} disabled={busy} data-new-page="" onClick={() => { setBusy(true); newPage(null).finally(() => setBusy(false)) }}>
      {children}
    </button>
  )
}

export function PageGlyph({ icon, size = 16 }: { icon: string | null; size?: number }) {
  return icon ? <span className="t-emoji" aria-hidden="true">{icon}</span> : <IconDoc size={size} />
}

// Меню страницы: «Переместить в…» открывает выбор родителя, «Выше» и «Ниже» двигают среди соседей.
function NodeMenu({ node, siblings, onMove }: { node: KbNode; siblings: KbNode[]; onMove: () => void }) {
  const { open, setOpen, root } = usePopover()
  const { reload } = useKb()
  const pop = useRef<HTMLDivElement>(null)
  // Дерево прокручивается и обрезает всё внутри себя: меню живёт в top layer (popover) и ставится по координатам кнопки.
  useLayoutEffect(() => {
    const el = pop.current
    const btn = root.current?.querySelector('button')
    if (!open || !el || !btn) return
    const r = btn.getBoundingClientRect()
    el.showPopover()
    el.style.top = `${Math.min(r.bottom + 4, window.innerHeight - el.offsetHeight - 8)}px`
    el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, window.innerWidth - el.offsetWidth - 8))}px`
  }, [open, root])
  const at = siblings.findIndex((s) => s.id === node.id)
  const shift = async (to: number) => {
    setOpen(false)
    try {
      await movePage({ id: node.id, parentId: node.parentId, position: to })
    } finally {
      await reload()
    }
  }
  return (
    <div className="t-menu-wrap" ref={root}>
      <button type="button" className="t-add t-more" aria-haspopup="menu" aria-expanded={open} aria-label={`Меню страницы «${node.title}»`} data-page-menu="" onClick={() => setOpen((o) => !o)}>
        <IconMore size={14} />
      </button>
      {open && (
        <div ref={pop} popover="manual" className="menu-pop node-pop" role="menu" aria-label="Действия со страницей">
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onMove() }}>Переместить в…</button>
          <button type="button" role="menuitem" disabled={at <= 0} onClick={() => shift(at - 1)}>Выше</button>
          <button type="button" role="menuitem" disabled={at < 0 || at >= siblings.length - 1} onClick={() => shift(at + 1)}>Ниже</button>
        </div>
      )}
    </div>
  )
}

// Выбор нового родителя: корень и все страницы, кроме самой и её потомков (сервер всё равно отклонит цикл).
function MoveDialog({ node, onClose }: { node: KbNode | null; onClose: () => void }) {
  const { nodes, descendants, reload } = useKb()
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
      for (const n of nodes.filter((x) => x.parentId === pid).sort((a, b) => a.position - b.position)) {
        if (banned.has(n.id)) continue
        out.push({ n, depth })
        walk(n.id, depth + 1)
      }
    }
    walk(null, 0)
    return out
  }, [node, nodes, descendants])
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
                  <PageGlyph icon={n.icon} size={15} />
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

export function Tree({ onNavigate }: { onNavigate: () => void }) {
  const { nodes } = useKb()
  const params = useParams<{ id?: string }>()
  const current = params.id ?? null
  const newPage = useNewPage()
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [moving, setMoving] = useState<KbNode | null>(null)
  const byParent = useMemo(() => {
    const m = new Map<string | null, KbNode[]>()
    for (const n of [...nodes].sort((a, b) => a.position - b.position)) m.set(n.parentId, [...(m.get(n.parentId) ?? []), n])
    return m
  }, [nodes])

  const toggle = (id: string) => setClosed((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const add = async (pid: string) => {
    setClosed((c) => { const n = new Set(c); n.delete(pid); return n })
    await newPage(pid)
    onNavigate()
  }

  const list = (pid: string | null) => {
    const kids = byParent.get(pid)
    if (!kids?.length) return null
    return (
      <ul>
        {kids.map((n) => {
          const has = byParent.has(n.id)
          const open = !closed.has(n.id)
          return (
            <li key={n.id} data-tree-node={n.id}>
              <div className={'t-row' + (n.id === current ? ' is-current' : '')}>
                {has ? (
                  <button type="button" className="t-chev" aria-expanded={open} aria-label={`${open ? 'Свернуть' : 'Развернуть'} «${n.title}»`} onClick={() => toggle(n.id)}>
                    <IconChevron />
                  </button>
                ) : (
                  <span className="t-chev" aria-hidden="true" style={{ pointerEvents: 'none' }} />
                )}
                <Link className="t-link" href={`/dashboard/knowledge/${n.id}`} aria-current={n.id === current ? 'page' : undefined} onClick={onNavigate}>
                  <PageGlyph icon={n.icon} />
                  <span>{n.title || DEFAULT_TITLE}</span>
                </Link>
                <button type="button" className="t-add" aria-label={`Новая страница внутри «${n.title}»`} onClick={() => add(n.id)}>
                  <IconPlus size={14} />
                </button>
                <NodeMenu node={n} siblings={kids} onMove={() => setMoving(n)} />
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
      <MoveDialog key={moving?.id ?? 'none'} node={moving} onClose={() => setMoving(null)} />
    </nav>
  )
}
