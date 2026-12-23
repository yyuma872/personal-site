import type { Metadata } from 'next'
import Link from 'next/link'
import { NewPageButton } from '@/components/dashboard/knowledge/Tree'
import { requireOwnerPage } from '@/server/guard'
import { recentPages } from '@/server/kb'

export const metadata: Metadata = { title: 'База знаний' }

export default async function Page() {
  await requireOwnerPage()
  const recent = await recentPages(8)
  return (
    <section className="kb-empty">
      <p className="label">База знаний</p>
      <h1>
        {recent.length ? 'Выберите' : 'Начните с'} <em className="hl">{recent.length ? 'страницу' : 'первой страницы'}</em>
      </h1>
      <p className="small">{recent.length ? 'Дерево слева. Или продолжите с последних.' : 'Заметки, чек-листы и картинки. Видите только вы.'}</p>
      {recent.length > 0 && (
        <ul className="kb-recent" aria-label="Последние страницы">
          {recent.map((p) => (
            <li key={p.id}>
              <Link href={`/dashboard/knowledge/${p.id}`}>{p.title}</Link>
            </li>
          ))}
        </ul>
      )}
      <div className="kb-empty-actions">
        <NewPageButton />
        <NewPageButton className="btn btn-secondary" kind="folder" />
      </div>
    </section>
  )
}
