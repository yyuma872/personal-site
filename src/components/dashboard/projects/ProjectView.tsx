'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { MotionConfig } from 'motion/react'
import { isStale, repoUrl, type ProjectDetails } from '@/lib/projects/types'
import { commitsWord, dueText, ruDay, ruStamp, splitTitle } from '@/lib/projects/view'
import { deleteProject, syncProject } from '@/server/projects'
import { Confirm, StageBar, StatusWord } from './parts'
import { ProjectForm } from './ProjectForm'
import { ReportSection, type ReportData } from './ReportSection'
import { StageTrack } from './StageTrack'

const longDay = (day: string) => ruDay(day, { day: 'numeric', month: 'long', year: 'numeric' })

export function ProjectView({ details, report, today }: { details: ProjectDetails; report: ReportData; today: string }) {
  const { project, sync, commits } = details
  const router = useRouter()
  const [stages, setStages] = useState(details.stages)
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [removeError, setRemoveError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [syncNote, setSyncNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [allCommits, setAllCommits] = useState(false)
  const autoRepo = useRef<string | null>(null)

  const runSync = async () => {
    setSyncing(true)
    setSyncNote(null)
    try {
      const res = await syncProject(project.id)
      setSyncNote(res.ok ? { ok: true, text: res.added ? `Новых: ${res.added} ${commitsWord(res.added)}.` : 'Новых коммитов нет.' } : { ok: false, text: res.error })
      router.refresh()
    } catch {
      setSyncNote({ ok: false, text: 'Не удалось обновить. Проверьте связь и попробуйте ещё раз.' })
    }
    setSyncing(false)
  }
  // Устаревшие данные обновляются сами, страницу это не задерживает. Неудача тоже ставит syncedAt: повторов по кругу нет.
  useEffect(() => {
    if (!project.repo || autoRepo.current === project.repo || !isStale(sync?.syncedAt)) return
    autoRepo.current = project.repo
    void runSync()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- один раз на репозиторий
  }, [project.repo])

  const remove = async () => {
    setBusy(true)
    setRemoveError('')
    try {
      await deleteProject(project.id)
      router.push('/dashboard/projects')
    } catch {
      setRemoveError('Не получилось удалить, попробуйте ещё раз.')
      setBusy(false)
    }
  }

  const [head, tail] = splitTitle(project.name)
  const done = stages.filter((s) => s.status === 'done').length
  const current = stages.find((s) => s.status === 'doing') ?? stages.find((s) => s.status === 'todo')
  // Отметка о синхронизации с ошибкой: текст сервера показываем, пока не было новой попытки.
  const syncError = syncNote ? (syncNote.ok ? null : syncNote.text) : sync?.error
  const syncedOk = sync && !sync.error

  return (
    <MotionConfig reducedMotion="user">
      <div className="pj-page pj-one" data-project={project.name}>
        <Link className="pj-back" href="/dashboard/projects">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M9 2 4 7l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Все проекты
        </Link>
        <header className="page-head">
          <div>
            <p className="pj-kicker">
              <i className="tag-dot" data-color={project.color} aria-hidden="true" />
              <StatusWord status={project.status} />
            </p>
            <h1 className="page-title">
              {head}<em className="hl">{tail}</em>
            </h1>
            {project.description && <p className="pj-desc">{project.description}</p>}
          </div>
          <div className="tools">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>Изменить</button>
            <button type="button" className="btn btn-secondary btn-sm pf-danger" onClick={() => setRemoving(true)}>Удалить</button>
          </div>
        </header>

        <div className="pj-summary">
          <div className="pj-now">
            <p className="label">Сейчас</p>
            <p className="pj-now-title">{current?.title ?? (stages.length ? 'Все этапы сделаны' : 'Этапы не заданы')}</p>
            {stages.length > 0 && (
              <>
                <StageBar stages={stages} />
                <p className="pj-muted">Сделано {done} из {stages.length}</p>
              </>
            )}
          </div>
          <dl className="pj-facts">
            <div>
              <dt>Срок</dt>
              <dd>
                {project.dueAt ? (
                  <>
                    {longDay(project.dueAt)}
                    {project.status !== 'done' && <span className={project.dueAt < today ? 'pj-error' : 'pj-muted'}> · {dueText(project.dueAt, today)}</span>}
                  </>
                ) : (
                  'не задан'
                )}
              </dd>
            </div>
            {project.startedAt && <div><dt>Начат</dt><dd>{longDay(project.startedAt)}</dd></div>}
            <div>
              <dt>Репозиторий</dt>
              <dd>
                {project.repo ? (
                  <a href={repoUrl(project.repo)} target="_blank" rel="noopener noreferrer">{project.repo}</a>
                ) : (
                  'не указан'
                )}
              </dd>
            </div>
            {syncedOk && sync.openIssues !== null && <div><dt>Открыто на GitHub</dt><dd>задач {sync.openIssues}, pull request {sync.openPulls ?? 0}</dd></div>}
          </dl>
        </div>

        {project.repo && (
        <div className="pj-sync" data-sync="">
          <div>
            <p className="pj-muted" role="status">
              {syncing
                ? 'Обновляем из GitHub…'
                : sync
                  ? `${sync.error ? 'Последняя попытка' : 'Обновлено'} ${ruStamp(sync.syncedAt)}${sync.defaultBranch ? `, ветка ${sync.defaultBranch}` : ''}. ${syncNote?.ok ? syncNote.text : ''}`
                  : 'Ещё не синхронизировали.'}
            </p>
            {!syncing && syncError && <p role="alert" className="pj-error">{syncError}</p>}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={runSync} disabled={syncing}>Обновить из GitHub</button>
        </div>
        )}

        <StageTrack projectId={project.id} stages={stages} onChange={setStages} />

        {commits.length > 0 ? (
          <>
            <ReportSection
              projectId={project.id}
              initial={report}
              version={`${sync?.syncedAt.getTime()}|${project.name}|${stages.filter((s) => s.status === 'done').map((s) => s.id + s.title).join()}`}
            />
            <section className="pj-sec" aria-labelledby="pj-commits-title">
              <h2 id="pj-commits-title">Последние коммиты</h2>
              <ul className="pj-commits">
                {(allCommits ? commits : commits.slice(0, 10)).map((c) => (
                  <li key={c.sha}>
                    <a href={c.url} target="_blank" rel="noopener noreferrer">
                      <span className="pj-line">{c.message.split('\n')[0]}</span>
                      <span className="pj-muted">
                        <span className="mono">{c.sha.slice(0, 7)}</span> · {c.login ?? c.author} · {ruStamp(c.committedAt)}
                        {c.additions !== null && ` · +${c.additions} / −${c.deletions}`}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
              {!allCommits && commits.length > 10 && (
                <button type="button" className="text-btn pj-more" onClick={() => setAllCommits(true)}>Показать все {commits.length}</button>
              )}
            </section>
          </>
        ) : (
          <section className="pj-sec pj-empty">
            <h2>{project.repo ? 'Коммитов пока нет' : 'Репозиторий не подключён'}</h2>
            <p>
              {project.repo
                ? syncing
                  ? 'Загружаем историю из GitHub, это может занять до полуминуты.'
                  : 'Появятся после синхронизации, если в ветке по умолчанию есть коммиты.'
                : 'Укажите репозиторий в виде owner/name, и здесь будут графики, отчёт за период и список коммитов.'}
            </p>
            {!project.repo && <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(true)}>Указать репозиторий</button>}
          </section>
        )}

        {editing && (
          <ProjectForm
            project={project}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false)
              setSyncNote(null)
              router.refresh()
            }}
          />
        )}
        {removing && <Confirm title={`Удалить «${project.name}»?`} text="Проект, его этапы и загруженные коммиты пропадут из кабинета. Репозиторий на GitHub не тронем." busy={busy} error={removeError} onConfirm={remove} onClose={() => setRemoving(false)} />}
      </div>
    </MotionConfig>
  )
}
