'use client'

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useParams, usePathname } from 'next/navigation'
import type { SortMode, Tag } from '@/lib/kb'
import { IconGraph, IconLock, IconPanel, IconSearch } from './icons'
import { SearchDialog } from './SearchDialog'
import { DEFAULT_TITLE, KbProvider, useKb, type KbNode } from './kb-context'
import { SaveStatus } from './SaveStatus'
import { SortSelect } from './SortSelect'
import { FilterList, TagFilter } from './Tags'
import { CreateMenu, Tree } from './Tree'
import Link from 'next/link'
import { useVault, vault } from './vault/useVault'
import { announceLock } from '@/lib/vault/browser'
import { NewSecretDialog } from './vault/VaultDialogs'

const GRAPH = '/dashboard/knowledge/graph'
const NARROW = '(max-width: 760px)' // дерево шторкой только на телефоне, тот же порог в knowledge.css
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
  const root = usePathname() === GRAPH ? 'Граф' : 'База знаний'
  return (
    <nav className="kb-crumbs" aria-label="Путь">
      {chain.map((p) => (
        <span key={p.id} style={{ display: 'contents' }}>
          <Link href={`/dashboard/knowledge/${p.id}`} className="crumb">{p.title || DEFAULT_TITLE}</Link>
          <span className="sep" aria-hidden="true">/</span>
        </span>
      ))}
      <b aria-current={last ? 'page' : undefined}>{last ? last.title || DEFAULT_TITLE : root}</b>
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
  const { tags, secretParent, setSecretParent } = useKb()
  const vaultOpen = useVault().status === 'open'
  const onGraph = usePathname() === GRAPH
  const closeSecret = useCallback(() => setSecretParent(undefined), [setSecretParent])
  const [picked, setPicked] = useState<string[]>([])
  const selected = picked.filter((id) => tags.some((t) => t.id === id)) // удалённые теги выпадают из фильтра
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
    <div className={'kb' + (wide ? '' : ' is-collapsed')} data-kb="" translate={vaultOpen ? 'no' : undefined}>
      <aside id={treeId} className={'kb-tree' + (drawer ? ' is-open' : '')} aria-label="Страницы базы знаний" inert={!shown} data-kb-tree="">
        <div className="kb-tree-head">
          <span className="label">Страницы</span>
          <CreateMenu parentId={null} label="Создать в корне" onCreated={close} />
        </div>
        <Link href={GRAPH} className="t-graph" data-graph-link="" aria-current={onGraph ? 'page' : undefined} onClick={close}>
          <IconGraph />
          Граф
        </Link>
        <SortSelect />
        <TagFilter selected={selected} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} onReset={() => setPicked([])} />
        {selected.length ? <FilterList selected={selected} onNavigate={close} /> : <Tree onNavigate={close} />}
      </aside>
      {narrow && drawer && <div className="kb-scrim" aria-hidden="true" onClick={close} />}
      <div className="kb-doc">
        <div className="kb-bar">
          <button ref={toggleRef} type="button" className="bar-btn" data-tree-toggle="" aria-controls={treeId} aria-expanded={shown} aria-label={shown ? 'Скрыть страницы' : 'Показать страницы'} onClick={() => (narrow ? setDrawer((d) => !d) : setWide((w) => !w))}>
            <IconPanel />
          </button>
          <Crumbs />
          <SaveStatus />
          {vaultOpen && (
            <button type="button" className="search-btn v-lock-btn" data-vault-lock="" aria-label="Заблокировать сейф" onClick={() => { vault.lock(); announceLock() }}>
              <IconLock size={18} />
              <span className="t">Заблокировать</span>
            </button>
          )}
          <button ref={searchBtn} type="button" className="search-btn" data-search-open="" aria-label="Поиск" aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'} onClick={() => setSearch(true)}>
            <IconSearch />
            <span className="t">Поиск</span>
            <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
        </div>
        {children}
      </div>
      {secretParent !== undefined && <NewSecretDialog parentId={secretParent} onClose={closeSecret} />}
      {search && <SearchDialog onClose={closeSearch} />}
    </div>
  )
}

export function KbFrame({ initial, tags, sort, children }: { initial: KbNode[]; tags: Tag[]; sort: SortMode; children: ReactNode }) {
  return (
    <KbProvider initial={initial} initialTags={tags} initialSort={sort}>
      <Frame>{children}</Frame>
    </KbProvider>
  )
}
