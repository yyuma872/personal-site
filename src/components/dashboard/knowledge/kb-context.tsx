'use client'

import { listTree, setKbSort } from '@/server/kb'
import { vault, useVault, useVaultWatch } from './vault/useVault'
import { sortNodes, type SortableNode, type SortMode, type Tag } from '@/lib/kb'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type KbNode = SortableNode & { icon: string | null }
export type SaveState = { kind: 'idle' } | { kind: 'dirty' } | { kind: 'saved'; at: string } | { kind: 'error' } | { kind: 'conflict' }

type Ctx = {
  nodes: KbNode[]
  status: SaveState
  setStatus: (s: SaveState) => void
  addNode: (n: KbNode) => void
  renameNode: (id: string, title: string) => void
  patchNode: (id: string, patch: Partial<KbNode>) => void
  reload: () => Promise<void>
  removeSubtree: (id: string) => void
  descendants: (id: string) => KbNode[]
  /** Дети в порядке выбранной сортировки. */
  childrenOf: (id: string | null) => KbNode[]
  tags: Tag[]
  setTags: (f: (t: Tag[]) => Tag[]) => void
  sort: SortMode
  setSort: (m: SortMode) => void
  /** Куда создаётся защищённая запись; undefined — окно сейфа закрыто. */
  secretParent: string | null | undefined
  setSecretParent: (id: string | null | undefined) => void
}

const KbContext = createContext<Ctx | null>(null)

export function useKb(): Ctx {
  const c = useContext(KbContext)
  if (!c) throw new Error('useKb вне KbProvider')
  return c
}

// Дерево живёт на клиенте: сервер отдаёт первый снимок, дальше правят действия (создание, удаление, заголовок).
export function KbProvider({ initial, initialTags, initialSort, children }: { initial: KbNode[]; initialTags: Tag[]; initialSort: SortMode; children: ReactNode }) {
  const [stored, setNodes] = useState(initial)
  const { titles } = useVault()
  useVaultWatch()
  // Настоящие названия записей накладываются только на время, пока сейф открыт: в самом дереве и на сервере их нет.
  const nodes = useMemo(() => (titles.size ? stored.map((n) => (n.kind === 'secret' && titles.has(n.id) ? { ...n, title: titles.get(n.id)! } : n)) : stored), [stored, titles])
  const [secretParent, setSecretParent] = useState<string | null | undefined>()
  const [tags, setTags] = useState(initialTags)
  const [sort, setSortState] = useState(initialSort)
  const [status, setStatus] = useState<SaveState>({ kind: 'idle' })
  const addNode = useCallback((n: KbNode) => setNodes((ns) => (ns.some((x) => x.id === n.id) ? ns : [...ns, n])), [])
  const renameNode = useCallback((id: string, title: string) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, title } : n))), [])
  const patchNode = useCallback((id: string, patch: Partial<KbNode>) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, ...patch } : n))), [])
  const reload = useCallback(async () => setNodes(await listTree()), [])
  const descendants = useCallback(
    (id: string) => {
      const out: KbNode[] = []
      const walk = (pid: string) => nodes.filter((n) => n.parentId === pid).forEach((n) => (out.push(n), walk(n.id)))
      walk(id)
      return out
    },
    [nodes],
  )
  const removeSubtree = useCallback(
    (id: string) => {
      const gone = new Set([id, ...descendants(id).map((n) => n.id)])
      vault.forget([...gone])
      setNodes((ns) => ns.filter((n) => !gone.has(n.id)))
    },
    [descendants],
  )
  const sorted = useMemo(() => {
    const m = new Map<string | null, KbNode[]>()
    for (const n of sortNodes(nodes, sort)) m.set(n.parentId, [...(m.get(n.parentId) ?? []), n])
    return m
  }, [nodes, sort])
  const childrenOf = useCallback((id: string | null) => sorted.get(id) ?? [], [sorted])
  // Выбор сразу виден, на сервере сохраняется следом: не сохранился — в этой вкладке он всё равно действует.
  const setSort = useCallback((m: SortMode) => {
    setSortState(m)
    setKbSort(m).catch(() => {})
  }, [])
  const value = useMemo(
    () => ({ nodes, status, setStatus, addNode, renameNode, patchNode, reload, removeSubtree, descendants, childrenOf, tags, setTags, sort, setSort, secretParent, setSecretParent }),
    [nodes, status, addNode, renameNode, patchNode, reload, removeSubtree, descendants, childrenOf, tags, sort, setSort, secretParent],
  )
  return <KbContext.Provider value={value}>{children}</KbContext.Provider>
}

export const DEFAULT_TITLE = 'Без названия'
