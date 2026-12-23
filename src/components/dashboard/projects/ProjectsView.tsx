'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectListItem, type ProjectStatus } from '@/lib/projects/types'
import { commitsWord, ruStamp } from '@/lib/projects/view'
import { plural } from '../knowledge/plural'
import { Sparkline } from './charts'
import { StatusWord } from './parts'
import { ProjectForm } from './ProjectForm'

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0)

function Row({ p }: { p: ProjectListItem }) {
  const month = sum(p.activity)
  // Для полоски хватает числа сделанных и остальных: состав по этапам виден на странице проекта.
  const share = p.stagesTotal ? p.stagesDone / p.stagesTotal : 0
  return (
    <li>
      <Link className="pj-row" href={`/dashboard/projects/${p.id}`} data-project-row={p.name}>
        <span className="pj-name">
          <i className="tag-dot" data-color={p.color} aria-hidden="true" />
          <b>{p.name}</b>
          <StatusWord status={p.status} />
        </span>
        <span className="pj-stage">
          {p.stagesTotal ? (
            <>
              <span className="pj-line">{p.currentStage ?? 'Все этапы сделаны'}</span>
              <span className="pj-progress">
                <span className="meter" aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></span>
                <span>{p.stagesDone} из {p.stagesTotal}</span>
              </span>
            </>
          ) : (
            <span className="pj-muted">Этапов пока нет</span>
          )}
        </span>
        <span className="pj-commit">
          {p.lastCommit ? (
            <>
              <span className="pj-line">{p.lastCommit.message.split('\n')[0]}</span>
              <span className="pj-muted">{ruStamp(p.lastCommit.committedAt)}</span>
            </>
          ) : (
            <span className="pj-muted">{p.repo ? 'Коммитов пока нет' : 'Без репозитория'}</span>
          )}
          {p.sync?.error && <span className="pj-error">Синхронизация не удалась</span>}
        </span>
        <span className="pj-activity">
          <Sparkline values={p.activity} />
          <span className="pj-muted">{month} {commitsWord(month)} за 30 дней</span>
        </span>
      </Link>
    </li>
  )
}

export function ProjectsView({ initial }: { initial: ProjectListItem[] }) {
  const router = useRouter()
  const [filter, setFilter] = useState<ProjectStatus | 'all'>('all')
  const [creating, setCreating] = useState(false)
  const count = (s: ProjectStatus) => initial.filter((p) => p.status === s).length
  const shown = filter === 'all' ? initial : initial.filter((p) => p.status === filter)
  const month = sum(initial.map((p) => sum(p.activity)))

  return (
    <div className="pj-page" data-projects="">
      <header className="page-head">
        <div>
          <p className="label">Проекты</p>
          <h1 className="page-title">
            Что я <em className="hl">делаю</em>
          </h1>
          {initial.length > 0 && (
            <p className="page-sub">
              {initial.length} {plural(initial.length, 'проект', 'проекта', 'проектов')}, в работе {count('active')}. За 30 дней {month} {commitsWord(month)}.
            </p>
          )}
        </div>
        {initial.length > 0 && (
          <div className="tools">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>Новый проект</button>
          </div>
        )}
      </header>
      {initial.length === 0 ? (
        <div className="pj-empty">
          <h2>Проектов пока нет</h2>
          <p>Заведите первый: этапы покажут, что на каком шаге, а репозиторий на GitHub добавит коммиты, графики и отчёт за период.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>Новый проект</button>
        </div>
      ) : (
        <>
          <div className="pj-filter" role="group" aria-label="Фильтр по статусу">
            {(['all', ...PROJECT_STATUSES] as const).map((s) => (
              <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)}>
                {s === 'all' ? 'Все' : PROJECT_STATUS_LABELS[s]}
                <span>{s === 'all' ? initial.length : count(s)}</span>
              </button>
            ))}
          </div>
          {shown.length ? (
            <ul className="pj-list" aria-label="Проекты">
              {shown.map((p) => (
                <Row key={p.id} p={p} />
              ))}
            </ul>
          ) : (
            <p className="pj-none">С этим статусом проектов нет.</p>
          )}
        </>
      )}
      {creating && <ProjectForm project={null} onClose={() => setCreating(false)} onSaved={(p) => router.push(`/dashboard/projects/${p.id}`)} />}
    </div>
  )
}
