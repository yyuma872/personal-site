'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { deletePage } from '@/server/kb'
import { EditorLoader } from './EditorLoader'
import { DEFAULT_TITLE, useKb } from './kb-context'
import { PageHeader } from './PageHeader'
import { useAutosave } from './useAutosave'

export type PageData = { id: string; title: string; icon: string | null; cover: string | null; content: unknown[]; version: number; updatedAt: string }

const plural = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'вложенную страницу' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'вложенные страницы' : 'вложенных страниц')

export function PageView({ page }: { page: PageData }) {
  const router = useRouter()
  const { renameNode, patchNode, removeSubtree, descendants, status } = useKb()
  const [title, setTitle] = useState(page.title)
  const [icon, setIcon] = useState(page.icon)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const save = useAutosave(page)
  const kids = descendants(page.id).length

  const open = () => {
    setConfirm(true)
    dialog.current?.showModal()
  }
  const close = () => {
    setConfirm(false)
    dialog.current?.close()
  }
  const remove = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await deletePage(page.id)
      removeSubtree(page.id)
      router.push('/dashboard/knowledge')
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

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
      <PageHeader
        id={page.id}
        title={title}
        icon={icon}
        onIcon={(i) => {
          setIcon(i)
          patchNode(page.id, { icon: i })
          save.setIcon(i)
        }}
        onTitle={(t) => {
          setTitle(t)
          renameNode(page.id, t || DEFAULT_TITLE)
          save.setTitle(t)
        }}
        onEnter={() => document.querySelector<HTMLElement>('.bn-editor [contenteditable="true"]')?.focus()}
        onDelete={open}
      />
      <EditorLoader pageId={page.id} initial={page.content} onChange={save.setContent} />
      <dialog ref={dialog} className="kb-confirm" aria-labelledby="kb-del-title" onClose={() => setConfirm(false)} data-confirm="">
        {confirm && (
          <>
            <h2 id="kb-del-title">Удалить «{title || DEFAULT_TITLE}»?</h2>
            <p>
              {kids > 0 ? `Вместе с ней удалятся ${kids} ${plural(kids)} и все картинки. ` : 'Картинки страницы тоже удалятся. '}
              Это нельзя отменить.
            </p>
            {failed && <p role="alert" style={{ color: 'var(--danger)' }}>Не получилось удалить, попробуйте ещё раз.</p>}
            <form method="dialog">
              <button type="button" className="btn btn-secondary btn-sm" onClick={close} disabled={busy}>
                Отмена
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={remove} disabled={busy} data-confirm-delete="">
                Удалить
              </button>
            </form>
          </>
        )}
      </dialog>
    </div>
  )
}
