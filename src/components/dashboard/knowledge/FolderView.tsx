'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CLICKS_TZ } from '@/lib/dashboard/clicks'
import { Backlinks } from './Backlinks'
import { DeleteDialog } from './DeleteDialog'
import { DEFAULT_TITLE, useKb } from './kb-context'
import { PageHeader } from './PageHeader'
import type { PageData } from './PageView'
import { plural } from './plural'
import { SortSelect } from './SortSelect'
import { TagChips } from './Tags'
import { NewPageButton, PageGlyph } from './Tree'
import { useAutosave } from './useAutosave'
import { usePageMeta } from './usePageMeta'

// Часовой пояс задан: сервер и браузер должны написать одну и ту же дату.
const day = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: CLICKS_TZ })

// Папка: название, теги и список содержимого, подпапки сверху. Редактора нет.
export function FolderView({ page }: { page: PageData }) {
  const { childrenOf, descendants, status } = useKb()
  const save = useAutosave(page)
  const meta = usePageMeta(page, save)
  const [confirm, setConfirm] = useState(false)
  const kids = childrenOf(page.id)
  const list = [...kids.filter((n) => n.kind === 'folder'), ...kids.filter((n) => n.kind !== 'folder')]
  const inside = descendants(page.id)
  const secrets = inside.filter((n) => n.kind === 'secret').length
  const folders = inside.filter((n) => n.kind === 'folder').length
  const count = [
    inside.length - folders && `${inside.length - folders} ${plural(inside.length - folders, 'страница', 'страницы', 'страниц')}`,
    folders && `${folders} ${plural(folders, 'папка', 'папки', 'папок')}`,
  ].filter(Boolean).join(' и ') + (secrets ? `, из них защищённых записей: ${secrets}` : '')

  return (
    <div className="kb-page kb-folder" data-folder="">
      {status.kind === 'conflict' && (
        <div className="kb-banner" role="alert" data-conflict="">
          <span>Папка изменена в другой вкладке — обновить</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.location.reload()}>Обновить</button>
        </div>
      )}
      <PageHeader id={page.id} kind="folder" {...meta} onEnter={() => {}} onDelete={() => setConfirm(true)} />
      <div className="folder-body">
        <div className="folder-bar">
          <NewPageButton className="btn btn-secondary btn-sm" parentId={page.id} />
          <NewPageButton className="btn btn-secondary btn-sm" parentId={page.id} kind="folder" />
          <SortSelect />
        </div>
        {list.length ? (
          <ul className="folder-list" aria-label="Содержимое папки">
            {list.map((n) => (
              <li key={n.id} data-folder-item={n.id}>
                <Link href={`/dashboard/knowledge/${n.id}`}>
                  <PageGlyph icon={n.icon} kind={n.kind} size={18} />
                  <span className="name">{n.title || DEFAULT_TITLE}</span>
                  <span className="chips"><TagChips ids={n.tagIds} /></span>
                  <time dateTime={n.updatedAt.toISOString()} title="Изменено">{day.format(n.updatedAt)}</time>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="kb-none">В папке пока пусто.</p>
        )}
      </div>
      <Backlinks pageId={page.id} />
      {confirm && (
        <DeleteDialog
          id={page.id}
          title={meta.title || DEFAULT_TITLE}
          text={count ? `Внутри ${count}: всё удалится вместе с папкой и картинками.` : 'Папка пустая.'}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  )
}
