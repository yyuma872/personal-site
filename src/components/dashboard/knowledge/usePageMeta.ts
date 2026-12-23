import { useState } from 'react'
import { DEFAULT_TITLE, useKb } from './kb-context'
import type { useAutosave } from './useAutosave'

// Название и иконка открытой страницы или папки: правка сразу видна в дереве и уходит в автосохранение.
export function usePageMeta(page: { id: string; title: string; icon: string | null }, save: ReturnType<typeof useAutosave>) {
  const { renameNode, patchNode } = useKb()
  const [title, setTitle] = useState(page.title)
  const [icon, setIcon] = useState(page.icon)
  return {
    title,
    icon,
    onIcon: (i: string | null) => {
      setIcon(i)
      patchNode(page.id, { icon: i })
      save.setIcon(i)
    },
    onTitle: (t: string) => {
      setTitle(t)
      renameNode(page.id, t || DEFAULT_TITLE)
      save.setTitle(t)
    },
  }
}
