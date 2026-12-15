'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createPage } from '@/server/kb'
import { IconChevron, IconDoc, IconPlus } from './icons'
import { DEFAULT_TITLE, useKb, type KbNode } from './kb-context'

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

export function Tree({ onNavigate }: { onNavigate: () => void }) {
  const { nodes } = useKb()
  const params = useParams<{ id?: string }>()
  const current = params.id ?? null
  const newPage = useNewPage()
  const [closed, setClosed] = useState<Set<string>>(new Set())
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
                  <IconDoc />
                  <span>{n.title || DEFAULT_TITLE}</span>
                </Link>
                <button type="button" className="t-add" aria-label={`Новая страница внутри «${n.title}»`} onClick={() => add(n.id)}>
                  <IconPlus size={14} />
                </button>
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
    </nav>
  )
}
