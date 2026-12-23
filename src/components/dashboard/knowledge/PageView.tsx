'use client'

import { useState } from 'react'
import { Backlinks } from './Backlinks'
import { DeleteDialog } from './DeleteDialog'
import { EditorLoader } from './EditorLoader'
import { DEFAULT_TITLE, useKb } from './kb-context'
import { PageHeader } from './PageHeader'
import { plural } from './plural'
import { useAutosave } from './useAutosave'
import { usePageMeta } from './usePageMeta'

export type PageData = { id: string; title: string; icon: string | null; cover: string | null; content: unknown[]; version: number; updatedAt: string }

export function PageView({ page }: { page: PageData }) {
  const { descendants, status } = useKb()
  const save = useAutosave(page)
  const meta = usePageMeta(page, save)
  const [confirm, setConfirm] = useState(false)
  const kids = descendants(page.id).length

  return (
    <div className="kb-page" data-editor="">
      {status.kind === 'conflict' && (
        <div className="kb-banner" role="alert" data-conflict="">
          <span>Страница изменена в другой вкладке — обновить</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.location.reload()}>
            Обновить
          </button>
        </div>
      )}
      <PageHeader id={page.id} kind="page" {...meta} onEnter={() => document.querySelector<HTMLElement>('.bn-editor [contenteditable="true"]')?.focus()} onDelete={() => setConfirm(true)} />
      <EditorLoader pageId={page.id} initial={page.content} onChange={save.setContent} />
      <Backlinks pageId={page.id} />
      {confirm && (
        <DeleteDialog
          id={page.id}
          title={meta.title || DEFAULT_TITLE}
          text={kids > 0 ? `Вместе с ней удалятся ${kids} ${plural(kids, 'вложенную страницу', 'вложенные страницы', 'вложенных страниц')} и все картинки.` : 'Картинки страницы тоже удалятся.'}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  )
}
