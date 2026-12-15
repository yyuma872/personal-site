'use client'

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useParams } from 'next/navigation'
import { IconPanel, IconPlus, IconSearch } from './icons'
import { SearchDialog } from './SearchDialog'
import { DEFAULT_TITLE, KbProvider, useKb, type KbNode } from './kb-context'
import { SaveStatus } from './SaveStatus'
import { Tree, useNewPage } from './Tree'
import Link from 'next/link'

const NARROW = '(max-width: 1023px)'
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(NARROW)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
const useNarrow = () => useSyncExternalStore(subscribe, () => window.matchMedia(NARROW).matches, () => false)

function Crumbs() {
  const { nodes } = useKb()
  const { id } = useParams<{ id?: string }>()
  const chain: KbNode[] = []
  for (let n = nodes.find((x) => x.id === id); n; n = nodes.find((x) => x.id === n!.parentId)) chain.unshift(n)
  const last = chain.pop()
  return (
    <nav className="kb-crumbs" aria-label="Путь">
      {chain.map((p) => (
        <span key={p.id} style={{ display: 'contents' }}>
          <Link href={`/dashboard/knowledge/${p.id}`} className="crumb">{p.title || DEFAULT_TITLE}</Link>
          <span className="sep" aria-hidden="true">/</span>
        </span>
      ))}
      <b aria-current={last ? 'page' : undefined}>{last ? last.title || DEFAULT_TITLE : 'База знаний'}</b>
    </nav>
  )
}

function Frame({ children }: { children: ReactNode }) {
  const narrow = useNarrow()
  const [wide, setWide] = useState(true)
  const [drawer, setDrawer] = useState(false)
  const [search, setSearch] = useState(false)
  const mac = useSyncExternalStore(() => () => {}, () => /Mac|iPhone|iPad/.test(navigator.platform), () => false)
  const searchBtn = useRef<HTMLButtonElement>(null)
  const treeId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const newPage = useNewPage()
  const shown = narrow ? drawer : wide
  const close = () => setDrawer(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearch(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const closeSearch = () => {
    setSearch(false)
    requestAnimationFrame(() => searchBtn.current?.focus())
  }

  // Esc закрывает шторку, фокус возвращается на кнопку.
  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setDrawer(false)
      toggleRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer])

  return (
    <div className={'kb' + (wide ? '' : ' is-collapsed')} data-kb="">
      <aside id={treeId} className={'kb-tree' + (drawer ? ' is-open' : '')} aria-label="Страницы базы знаний" inert={!shown} data-kb-tree="">
        <div className="kb-tree-head">
          <span className="label">Страницы</span>
          <button type="button" className="t-add" style={{ opacity: 1 }} aria-label="Новая страница" data-tree-new="" onClick={() => newPage(null).then(close)}>
            <IconPlus size={14} />
          </button>
        </div>
        <Tree onNavigate={close} />
      </aside>
      {narrow && drawer && <div className="kb-scrim" aria-hidden="true" onClick={close} />}
      <div className="kb-doc">
        <div className="kb-bar">
          <button ref={toggleRef} type="button" className="bar-btn" data-tree-toggle="" aria-controls={treeId} aria-expanded={shown} aria-label={shown ? 'Скрыть страницы' : 'Показать страницы'} onClick={() => (narrow ? setDrawer((d) => !d) : setWide((w) => !w))}>
            <IconPanel />
          </button>
          <Crumbs />
          <SaveStatus />
          <button ref={searchBtn} type="button" className="search-btn" data-search-open="" aria-label="Поиск" aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'} onClick={() => setSearch(true)}>
            <IconSearch />
            <span className="t">Поиск</span>
            <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
        </div>
        {children}
      </div>
      {search && <SearchDialog onClose={closeSearch} />}
    </div>
  )
}

export function KbFrame({ initial, children }: { initial: KbNode[]; children: ReactNode }) {
  return (
    <KbProvider initial={initial}>
      <Frame>{children}</Frame>
    </KbProvider>
  )
}
