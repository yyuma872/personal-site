'use client'

import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, Reorder, useDragControls } from 'motion/react'
import { EASE_OUT } from '@/components/shell/motion'
import { STAGE_STATUSES, STAGE_STATUS_LABELS, STAGE_TITLE_MAX, type Stage, type StageStatus } from '@/lib/projects/types'
import { moveItem, ruStamp } from '@/lib/projects/view'
import { addStage, deleteStage, reorderStages, setStageStatus, updateStage } from '@/server/projects'
import { Grip } from '../portfolio/parts'
import { Confirm } from './parts'

type RowProps = {
  stage: Stage
  onMove: (dir: number) => void
  onDrop: () => void
  onStatus: (status: StageStatus) => void
  onRename: (title: string) => void
  onRemove: () => void
}

function Row({ stage, onMove, onDrop, onStatus, onRename, onRemove }: RowProps) {
  const controls = useDragControls()
  const [editing, setEditing] = useState(false)
  const rename = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const title = String(new FormData(e.currentTarget).get('title')).trim()
    setEditing(false)
    if (title && title !== stage.title) onRename(title)
  }
  return (
    <Reorder.Item
      as="li"
      value={stage}
      className="pj-step"
      data-status={stage.status}
      data-stage={stage.title}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      transition={{ duration: 0.2, ease: EASE_OUT }}
    >
      <button
        type="button"
        className="drag-handle"
        aria-label={`Переместить «${stage.title}», Alt и стрелки вверх или вниз`}
        onPointerDown={(e) => {
          e.preventDefault()
          controls.start(e)
        }}
        onKeyDown={(e) => {
          if (!e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
          e.preventDefault()
          onMove(e.key === 'ArrowDown' ? 1 : -1)
        }}
      >
        <Grip />
      </button>
      <span className="pj-node" aria-hidden="true" />
      {editing ? (
        <form className="pj-step-title" onSubmit={rename}>
          <input
            name="title"
            className="input"
            aria-label="Название этапа"
            defaultValue={stage.title}
            maxLength={STAGE_TITLE_MAX}
            autoFocus
            onBlur={(e) => e.currentTarget.form?.requestSubmit()}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              e.currentTarget.value = stage.title
              setEditing(false)
            }}
          />
        </form>
      ) : (
        <button type="button" className="pj-step-title" aria-label={`Переименовать «${stage.title}»`} onClick={() => setEditing(true)}>
          <span>{stage.title}</span>
          {stage.doneAt && <small>{ruStamp(stage.doneAt)}</small>}
        </button>
      )}
      <div className="seg seg-s pj-step-status" role="group" aria-label={`Статус этапа «${stage.title}»`}>
        {STAGE_STATUSES.map((s) => (
          <button key={s} type="button" aria-pressed={stage.status === s} onClick={() => stage.status !== s && onStatus(s)}>
            {STAGE_STATUS_LABELS[s]}
          </button>
        ))}
      </div>
      <button type="button" className="pj-x" aria-label={`Удалить этап «${stage.title}»`} onClick={onRemove}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
    </Reorder.Item>
  )
}

const FAILED = 'Не удалось сохранить. Обновите страницу и попробуйте ещё раз.'

export function StageTrack({ projectId, stages, onChange }: { projectId: string; stages: Stage[]; onChange: (next: (s: Stage[]) => Stage[]) => void }) {
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<Stage | null>(null)
  const [adding, setAdding] = useState(false)
  // Порядок на конец перетаскивания: обработчик onDragEnd видит старый список.
  const latest = useRef(stages)
  useLayoutEffect(() => {
    latest.current = stages
  }, [stages])
  const saved = useRef(stages.map((s) => s.id).join())

  // Server actions выполняются по очереди, поэтому частые нажатия не перепутают порядок записи.
  const run = async (action: () => Promise<{ ok: true } | { ok: false; error: string } | void>, undo: () => void) => {
    setError('')
    try {
      const res = await action()
      if (res && !res.ok) {
        undo()
        setError(res.error)
      }
    } catch {
      undo()
      setError(FAILED)
    }
  }
  const patch = (id: string, set: Partial<Stage>) => onChange((list) => list.map((s) => (s.id === id ? { ...s, ...set } : s)))

  const saveOrder = (next: Stage[]) => {
    const ids = next.map((s) => s.id)
    if (ids.join() === saved.current) return
    const before = saved.current
    saved.current = ids.join()
    void run(
      () => reorderStages(projectId, ids),
      () => {
        saved.current = before
        const order = before.split(',')
        onChange((list) => [...list].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)))
      },
    )
  }
  const setStatus = (stage: Stage, status: StageStatus) => {
    patch(stage.id, { status, doneAt: status === 'done' ? new Date() : null })
    void run(
      async () => {
        const res = await setStageStatus(stage.id, status)
        if (res.ok) patch(stage.id, { doneAt: res.stage.doneAt })
        return res
      },
      () => patch(stage.id, stage),
    )
  }
  const rename = (stage: Stage, title: string) => {
    patch(stage.id, { title })
    void run(() => updateStage(stage.id, { title }), () => patch(stage.id, { title: stage.title }))
  }
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const title = String(new FormData(form).get('title')).trim()
    if (!title) return
    setAdding(true)
    await run(
      async () => {
        const res = await addStage(projectId, { title })
        if (res.ok) {
          onChange((list) => [...list, res.stage])
          saved.current = [...latest.current, res.stage].map((s) => s.id).join()
          form.reset()
        }
        return res
      },
      () => {},
    )
    setAdding(false)
  }
  const remove = (stage: Stage) => {
    setRemoving(null)
    const index = latest.current.findIndex((s) => s.id === stage.id)
    onChange((list) => list.filter((s) => s.id !== stage.id))
    saved.current = saved.current.split(',').filter((id) => id !== stage.id).join()
    void run(
      () => deleteStage(stage.id),
      () => onChange((list) => [...list.slice(0, index), stage, ...list.slice(index)]),
    )
  }

  return (
    <section className="pj-sec" aria-labelledby="pj-stages-title">
      <h2 id="pj-stages-title">Этапы</h2>
      {stages.length ? (
        <Reorder.Group as="ol" axis="y" values={stages} onReorder={(next: Stage[]) => onChange(() => next)} className="pj-track">
          <AnimatePresence initial={false}>
            {stages.map((s, i) => (
              <Row
                key={s.id}
                stage={s}
                onMove={(dir) => {
                  const next = moveItem(latest.current, i, dir)
                  onChange(() => next)
                  saveOrder(next)
                }}
                onDrop={() => saveOrder(latest.current)}
                onStatus={(status) => setStatus(s, status)}
                onRename={(title) => rename(s, title)}
                onRemove={() => setRemoving(s)}
              />
            ))}
          </AnimatePresence>
        </Reorder.Group>
      ) : (
        <p className="pj-muted">Разбейте проект на шаги, и будет видно, что уже сделано и что сейчас в работе.</p>
      )}
      <form className="pj-add" onSubmit={add}>
        <input name="title" className="input" aria-label="Новый этап" placeholder="Новый этап" maxLength={STAGE_TITLE_MAX} autoComplete="off" />
        <button type="submit" className="btn btn-secondary btn-sm" disabled={adding}>Добавить</button>
      </form>
      {error && <p role="alert" className="pj-error">{error}</p>}
      {removing && <Confirm title={`Удалить этап «${removing.title}»?`} text="Этап пропадёт из проекта и из отчётов." onConfirm={() => remove(removing)} onClose={() => setRemoving(null)} />}
    </section>
  )
}
