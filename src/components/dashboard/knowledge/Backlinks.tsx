'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { listBacklinks } from '@/server/kb'
import { pageHref } from '@/lib/kb'
import { DEFAULT_TITLE } from './kb-context'
import { PageGlyph } from './Tree'

// «Ссылаются сюда». Запрос из браузера, а не при рендере: server actions идут по очереди, и правка, только что
// дописанная на предыдущей странице, успевает сохраниться до чтения ссылок.
export function Backlinks({ pageId }: { pageId: string }) {
  const [list, setList] = useState<Awaited<ReturnType<typeof listBacklinks>> | 'error'>([])
  useEffect(() => {
    let live = true
    listBacklinks(pageId).then(
      (r) => live && setList(r),
      () => live && setList('error'),
    )
    return () => {
      live = false
    }
  }, [pageId])
  if (!list.length) return null
  return (
    <section className="kb-backlinks" aria-labelledby="kb-backlinks-title" data-backlinks="">
      <h2 id="kb-backlinks-title" className="label">Ссылаются сюда</h2>
      {list === 'error' ? (
        <p className="kb-none" role="alert">Не получилось загрузить ссылки.</p>
      ) : (
        <ul>
          {list.map((p) => (
            <li key={p.id}>
              <Link href={pageHref(p.id)}>
                <PageGlyph icon={p.icon} kind={p.kind} />
                <span>{p.title || DEFAULT_TITLE}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
