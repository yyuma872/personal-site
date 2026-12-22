'use client'

import { useEffect, useState } from 'react'
import { savePage } from '@/server/kb'
import { DEFAULT_TITLE, useKb, type SaveState } from './kb-context'

export const SAVE_DELAY_MS = 800
const RETRY_MS = 5000

type Init = { id: string; updatedAt: string; version: number; title: string; icon: string | null; cover: string | null; content: unknown[] }

export const clock = (d: Date) => d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })

// Автосохранение с дебаунсом 800 мс. Один запрос за раз: следующий уходит, когда вернулся предыдущий, уже с новой версией.
// Конфликт версии ({conflict:true}) останавливает сохранение и ничего не стирает: ввод остаётся в редакторе.
function createSaver(init: Init, setStatus: (s: SaveState) => void, onSaved: (at: Date) => void) {
  const v = { ...init, dirty: false, saving: false, conflict: false }
  let timer: ReturnType<typeof setTimeout> | undefined

  async function flush(): Promise<void> {
    clearTimeout(timer)
    if (v.saving || v.conflict) return
    v.saving = true
    try {
      while (v.dirty && !v.conflict) {
        v.dirty = false
        try {
          const res = await savePage({ id: v.id, version: v.version, title: v.title.trim() || DEFAULT_TITLE, icon: v.icon, cover: v.cover, content: v.content })
          if ('conflict' in res) {
            v.conflict = true
            v.dirty = true
            setStatus({ kind: 'conflict' })
          } else {
            v.version = res.version
            onSaved(new Date(res.updatedAt))
            setStatus(v.dirty ? { kind: 'dirty' } : { kind: 'saved', at: clock(new Date(res.updatedAt)) })
          }
        } catch {
          v.dirty = true
          setStatus({ kind: 'error' })
          timer = setTimeout(() => void flush(), RETRY_MS)
          break
        }
      }
    } finally {
      v.saving = false
    }
  }

  function touch() {
    v.dirty = true
    if (!v.conflict) setStatus({ kind: 'dirty' })
    clearTimeout(timer)
    timer = setTimeout(() => void flush(), SAVE_DELAY_MS)
  }

  return {
    flush,
    pending: () => v.dirty || v.saving,
    setTitle(title: string) {
      v.title = title
      touch()
    },
    setIcon(icon: string | null) {
      v.icon = icon
      touch()
    },
    setContent(content: unknown[]) {
      v.content = content
      touch()
    },
  }
}

export function useAutosave(init: Init) {
  const { setStatus, patchNode } = useKb()
  const [saver] = useState(() => createSaver(init, setStatus, (updatedAt) => patchNode(init.id, { updatedAt })))

  useEffect(() => {
    setStatus({ kind: 'saved', at: clock(new Date(init.updatedAt)) })
    return () => setStatus({ kind: 'idle' })
  }, [init.updatedAt, setStatus])

  // Уход со страницы: несохранённое отправляем сразу, а закрытие вкладки с несохранённым спрашивает подтверждение.
  useEffect(() => {
    const out = () => void saver.flush()
    const hide = () => document.visibilityState === 'hidden' && out()
    const ask = (e: BeforeUnloadEvent) => {
      if (saver.pending()) e.preventDefault()
    }
    window.addEventListener('pagehide', out)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('pagehide', out)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('beforeunload', ask)
      out()
    }
  }, [saver])

  return saver
}
