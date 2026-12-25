'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { LEAD_KIND_LABELS, LEAD_STATUS_LABELS, LEAD_STATUSES, type LeadItem, type LeadStatus } from '@/lib/dashboard/leads'
import { ruStamp } from '@/lib/projects/view'
import { deleteClosedLeads, deleteLead, setLeadStatus } from '@/server/leads'
import { plural } from '../knowledge/plural'
import { Confirm, Dialog } from '../projects/parts'

// Цвет точки берётся у статусов проектов.
const TONE: Record<LeadStatus, string> = { new: 'active', in_progress: 'paused', closed: 'done' }
const Status = ({ status }: { status: LeadStatus }) => (
  <span className="pj-status" data-status={TONE[status]}>
    <i aria-hidden="true" />
    {LEAD_STATUS_LABELS[status]}
  </span>
)
const stamp = (iso: string) => ruStamp(new Date(iso))
const FAILED = 'Не получилось. Обновите страницу и попробуйте ещё раз.'

export function LeadsView({ leads }: { leads: LeadItem[] }) {
  const router = useRouter()
  const [openId, setOpenId] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [error, setError] = useState('')
  const [busy, start] = useTransition()
  const lead = leads.find((l) => l.id === openId)
  const fresh = leads.filter((l) => l.status === 'new').length
  const closed = leads.filter((l) => l.status === 'closed').length

  // Счётчик в меню рисует layout, а он при переходе внутри кабинета не перерисовывается.
  useEffect(() => router.refresh(), [router])

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: () => void) =>
    start(async () => {
      setError('')
      try {
        const res = await action()
        if (res.ok) done?.()
        else setError(res.error)
      } catch {
        setError(FAILED)
      }
      router.refresh()
    })
  const close = () => {
    setOpenId(null)
    setError('')
  }

  return (
    <div className="ld-page" data-leads="">
      <header className="page-head">
        <div>
          <p className="label">Заявки</p>
          <h1 className="page-title">
            Кто <em className="hl">пишет</em>
          </h1>
          {leads.length > 0 && (
            <p className="page-sub">
              {leads.length} {plural(leads.length, 'заявка', 'заявки', 'заявок')}, новых {fresh}. Каждая удалится сама через 12 месяцев.
            </p>
          )}
        </div>
        {closed > 0 && (
          <div className="tools">
            <button type="button" className="btn btn-secondary btn-sm" data-clear-closed="" onClick={() => setClearing(true)}>Удалить закрытые</button>
          </div>
        )}
      </header>
      {leads.length === 0 ? (
        <div className="pj-empty">
          <h2>Заявок пока нет</h2>
          <p>Здесь появятся сообщения из формы на главной странице. О каждой новой придёт уведомление в Telegram, если бот подключён.</p>
        </div>
      ) : (
        <ul className="pj-list" aria-label="Заявки">
          {leads.map((l) => (
            <li key={l.id}>
              <button type="button" className="ld-row" data-lead-row={l.name} data-status={l.status} onClick={() => setOpenId(l.id)}>
                <span className="ld-who">
                  <b>{l.name}</b>
                  <span className="pj-line pj-muted">{l.contact}</span>
                </span>
                <span className="ld-what">
                  <span className="pj-line">{LEAD_KIND_LABELS[l.kind]}</span>
                  <span className="pj-line pj-muted">{l.task || 'Без описания'}</span>
                </span>
                <span className="ld-meta">
                  <Status status={l.status} />
                  <span className="pj-muted">{stamp(l.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {lead && (
        <Dialog labelledBy="ld-title" className="ld-dialog" onClose={close}>
          <h2 id="ld-title">{lead.name}</h2>
          <dl className="pj-facts">
            <div><dt>Контакт</dt><dd>{lead.contact}</dd></div>
            <div><dt>Что нужно</dt><dd>{LEAD_KIND_LABELS[lead.kind]}</dd></div>
            <div><dt>Задача</dt><dd className="ld-task">{lead.task || 'Без описания'}</dd></div>
            <div><dt>Получена</dt><dd>{stamp(lead.createdAt)}</dd></div>
            <div><dt>Согласие</dt><dd>{stamp(lead.consentAt)}, версия текста <span className="ld-nowrap">{lead.consentVersion}</span></dd></div>
          </dl>
          <div className="seg ld-seg" role="group" aria-label="Статус заявки">
            {LEAD_STATUSES.map((s) => (
              <button key={s} type="button" aria-pressed={lead.status === s} disabled={busy} onClick={() => run(() => setLeadStatus(lead.id, s))}>
                {LEAD_STATUS_LABELS[s]}
              </button>
            ))}
          </div>
          {error && !asking && <p role="alert" className="pj-error">{error}</p>}
          <div className="pj-actions">
            <button type="button" className="btn btn-secondary btn-sm ld-delete" onClick={() => setAsking(true)}>Удалить</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={close}>Закрыть</button>
          </div>
        </Dialog>
      )}
      {clearing && (
        <Confirm
          title="Удалить закрытые заявки?"
          text={`Все закрытые заявки (${closed}) будут удалены вместе с контактами. Копии в Telegram останутся, их удалите в чате с ботом.`}
          busy={busy}
          error={error}
          onClose={() => {
            setClearing(false)
            setError('')
          }}
          onConfirm={() => run(deleteClosedLeads, () => setClearing(false))}
        />
      )}
      {lead && asking && (
        <Confirm
          title="Удалить заявку?"
          text={`Заявка от «${lead.name}» будет удалена вместе с контактом. Копия в Telegram останется, её удалите в чате с ботом.`}
          busy={busy}
          error={error}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run(
              () => deleteLead(lead.id),
              () => {
                setAsking(false)
                setOpenId(null)
              },
            )
          }
        />
      )}
    </div>
  )
}
