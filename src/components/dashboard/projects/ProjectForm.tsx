'use client'

import { useState, type FormEvent } from 'react'
import { PROJECT_COLORS, PROJECT_DESCRIPTION_MAX, PROJECT_NAME_MAX, PROJECT_STATUSES, PROJECT_STATUS_LABELS, type Project, type ProjectColor } from '@/lib/projects/types'
import { createProject, updateProject } from '@/server/projects'
import { Dialog } from './parts'

const COLOR_NAMES: Record<ProjectColor, string> = { gray: 'Серый', red: 'Красный', orange: 'Оранжевый', yellow: 'Жёлтый', green: 'Зелёный', teal: 'Бирюзовый', blue: 'Синий', purple: 'Фиолетовый' }

export function ProjectForm({ project, onSaved, onClose }: { project: Project | null; onSaved: (p: Project) => void; onClose: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '')
    const input = {
      name: text('name'),
      description: text('description'),
      status: text('status'),
      repo: text('repo'),
      color: text('color'),
      startedAt: text('startedAt') || null,
      dueAt: text('dueAt') || null,
    }
    setBusy(true)
    setError('')
    try {
      const res = project ? await updateProject(project.id, input) : await createProject(input)
      if (res.ok) return onSaved(res.project)
      setError(res.error)
    } catch {
      setError('Не удалось сохранить. Проверьте связь и попробуйте ещё раз.')
    }
    setBusy(false)
  }

  return (
    <Dialog labelledBy="pj-form-title" className="pj-form" onClose={onClose}>
      <form onSubmit={submit} data-project-form="">
        <h2 id="pj-form-title">{project ? 'Правка проекта' : 'Новый проект'}</h2>
        <div className="field">
          <label htmlFor="pj-name">Название</label>
          <input id="pj-name" name="name" className="input" required maxLength={PROJECT_NAME_MAX} defaultValue={project?.name} autoFocus autoComplete="off" />
        </div>
        <fieldset className="field">
          <legend>Статус</legend>
          <div className="pf-kinds">
            {PROJECT_STATUSES.map((s) => (
              <label key={s}>
                <input className="sr-only" type="radio" name="status" value={s} defaultChecked={s === (project?.status ?? 'idea')} />
                <span>{PROJECT_STATUS_LABELS[s]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="pj-desc">Описание</label>
          <textarea id="pj-desc" name="description" className="input" rows={3} maxLength={PROJECT_DESCRIPTION_MAX} defaultValue={project?.description} />
        </div>
        <div className="field">
          <label htmlFor="pj-repo">Репозиторий на GitHub</label>
          <input id="pj-repo" name="repo" className="input mono" placeholder="owner/name" defaultValue={project?.repo ?? ''} autoComplete="off" autoCapitalize="off" spellCheck={false} />
          {project?.repo && <p className="small">Если сменить репозиторий, загруженные коммиты прежнего удалятся.</p>}
        </div>
        <div className="pf-two">
          <div className="field">
            <label htmlFor="pj-start">Начат</label>
            <input id="pj-start" name="startedAt" type="date" className="input" defaultValue={project?.startedAt ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="pj-due">Срок</label>
            <input id="pj-due" name="dueAt" type="date" className="input" defaultValue={project?.dueAt ?? ''} />
          </div>
        </div>
        <fieldset className="field">
          <legend>Метка</legend>
          <div className="pj-colors">
            {PROJECT_COLORS.map((c) => (
              <label key={c}>
                <input className="sr-only" type="radio" name="color" value={c} defaultChecked={c === (project?.color ?? 'gray')} />
                <span title={COLOR_NAMES[c]}>
                  <i className="tag-dot" data-color={c} />
                  <span className="sr-only">{COLOR_NAMES[c]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="pf-form-error">{error}</p>}
        <div className="pj-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{project ? 'Сохранить' : 'Создать проект'}</button>
        </div>
      </form>
    </Dialog>
  )
}
