'use client'

import { listTree } from '@/server/kb'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type KbNode = { id: string; parentId: string | null; title: string; icon: string | null; position: number }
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
}

const KbContext = createContext<Ctx | null>(null)

export function useKb(): Ctx {
  const c = useContext(KbContext)
  if (!c) throw new Error('useKb вне KbProvider')
  return c
}

// Дерево живёт на клиенте: сервер отдаёт первый снимок, дальше правят действия (создание, удаление, заголовок).
export function KbProvider({ initial, children }: { initial: KbNode[]; children: ReactNode }) {
  const [nodes, setNodes] = useState(initial)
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
      setNodes((ns) => ns.filter((n) => !gone.has(n.id)))
    },
    [descendants],
  )
  const value = useMemo(() => ({ nodes, status, setStatus, addNode, renameNode, patchNode, reload, removeSubtree, descendants }), [nodes, status, addNode, renameNode, patchNode, reload, removeSubtree, descendants])
  return <KbContext.Provider value={value}>{children}</KbContext.Provider>
}

export const DEFAULT_TITLE = 'Без названия'
