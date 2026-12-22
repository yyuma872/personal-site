'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { COMMIT_TYPE_LABELS, MAX_PERIOD_DAYS, PERIOD_DAYS, reportMarkdown, type Period, type Report } from '@/lib/projects/report'
import { commitsWord, reportFileName, ruDay, ruStamp } from '@/lib/projects/view'
import { getProjectReport, saveProjectReport } from '@/server/projects'
import { Columns, Heatmap, Ranked } from './charts'
import { download } from './parts'

export type ReportData = { name: string; report: Report; heatmap: { days: string[]; counts: number[] } }

const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье']
const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const pad = (n: number) => String(n).padStart(2, '0')

/** version меняется после синхронизации и закрытия этапов: отчёт перечитывается с тем же периодом. */
export function ReportSection({ projectId, initial, version }: { projectId: string; initial: ReportData; version: string }) {
  const [data, setData] = useState(initial)
  const [period, setPeriod] = useState<Period>({ days: 30 })
  const [custom, setCustom] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const request = useRef(0)
  const seen = useRef(version)
  const r = data.report

  const load = async (next: Period) => {
    const id = ++request.current
    setBusy(true)
    setError('')
    try {
      const res = await getProjectReport(projectId, next)
      if (id !== request.current) return
      if (res.ok) {
        setData(res)
        setPeriod(next)
        setPage(null)
      } else setError(res.error)
    } catch {
      if (id === request.current) setError('Не удалось построить отчёт. Проверьте связь.')
    }
    if (id === request.current) setBusy(false)
  }
  useEffect(() => {
    if (seen.current === version) return
    seen.current = version
    void load(period)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- только по смене данных, не периода
  }, [version])

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    void load({ from: String(form.get('from')), to: String(form.get('to')) })
  }
  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const res = await saveProjectReport(projectId, period)
      if (res.ok) setPage(res.pageId)
      else setError(res.error)
    } catch {
      setError('Не удалось сохранить отчёт.')
    }
    setSaving(false)
  }

  const delta = r.total - r.previousTotal
  const n = r.days.length
  const tickAt = [...new Set([0, Math.floor((n - 1) / 2), n - 1])]
  const pressed = custom ? 'custom' : 'days' in period ? period.days : 'custom'

  return (
    <>
      <section className="pj-sec">
        <Heatmap days={data.heatmap.days} counts={data.heatmap.counts} />
      </section>
      <section className="pj-sec" aria-labelledby="pj-report-title">
        <h2 id="pj-report-title">Отчёт за период</h2>
        <div className="pj-period">
          <div className="seg seg-s" role="group" aria-label="Период">
            {PERIOD_DAYS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={pressed === d}
                onClick={() => {
                  setCustom(false)
                  void load({ days: d })
                }}
              >
                {d} дней
              </button>
            ))}
            <button type="button" aria-pressed={pressed === 'custom'} onClick={() => setCustom(true)}>Свой</button>
          </div>
          {custom && (
            <form className="pj-range" onSubmit={submit}>
              <label>
                <span>с</span>
                <input type="date" name="from" className="input" required min="2000-01-01" defaultValue={r.from} />
              </label>
              <label>
                <span>по</span>
                <input type="date" name="to" className="input" required min="2000-01-01" defaultValue={r.to} />
              </label>
              <button type="submit" className="btn btn-secondary btn-sm" title={`Не длиннее ${MAX_PERIOD_DAYS} дней`}>Показать</button>
            </form>
          )}
        </div>
        {error && <p role="alert" className="pj-error">{error}</p>}
        <div className="pj-report" data-busy={busy || undefined} data-report="">
          <div className="pj-total">
            <p className="pj-hero"><b data-report-total="">{r.total}</b> {commitsWord(r.total)}</p>
            <p className="pj-muted">
              {ruDay(r.from)} — {ruDay(r.to, { day: 'numeric', month: 'long', year: 'numeric' })}{' · '}
              {delta === 0 ? 'столько же, сколько' : `на ${Math.abs(delta)} ${delta > 0 ? 'больше' : 'меньше'}, чем`} за прошлый такой же период
            </p>
          </div>
          {r.total > 0 ? (
            <>
              <dl className="pj-facts">
                {r.busiest && (
                  <div><dt>Самый активный день</dt><dd>{ruDay(r.busiest.day)}, {r.busiest.count} {commitsWord(r.busiest.count)}</dd></div>
                )}
                <div><dt>Дней подряд</dt><dd>до {r.streak.longest}, сейчас {r.streak.current}</dd></div>
                {r.lines.counted > 0 && (
                  <div><dt>Строки кода</dt><dd>+{r.lines.additions} / −{r.lines.deletions}, посчитано для {r.lines.counted} из {r.total}</dd></div>
                )}
              </dl>
              <Columns
                title="Коммиты по дням"
                values={r.perDay}
                label={(i) => ruDay(r.days[i])}
                ticks={tickAt.map((at) => ({ at, text: ruDay(r.days[at], { day: 'numeric', month: 'short' }) }))}
                mark={r.busiest ? r.days.indexOf(r.busiest.day) : undefined}
              />
              <div className="pj-pair">
                <Columns title="По часам" values={r.hours} label={(i) => `с ${pad(i)}:00`} ticks={[0, 6, 12, 18, 23].map((at) => ({ at, text: `${pad(at)}` }))} />
                <Columns title="По дням недели" values={r.weekdays} label={(i) => WEEKDAYS[i]} ticks={WEEKDAYS_SHORT.map((text, at) => ({ at, text }))} />
              </div>
              <Ranked title="Типы работ" rows={r.types.map((t) => ({ key: t.type, name: COMMIT_TYPE_LABELS[t.type], value: t.count }))} />
            </>
          ) : (
            <p className="pj-muted">За этот период коммитов нет.</p>
          )}
          {r.closedStages.length > 0 && (
            <div className="pj-closed">
              <h3>Закрытые этапы</h3>
              <ul>
                {r.closedStages.map((s, i) => (
                  <li key={i}><span>{s.title}</span><span className="pj-muted">{ruStamp(s.doneAt)}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="pj-export">
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => download(reportFileName(data.name, r.from, r.to), reportMarkdown(data.name, r))}>Скачать .md</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy || saving} onClick={save}>Сохранить в базу знаний</button>
          <p className="small" role="status">
            {page && <>Сохранено. <Link href={`/dashboard/knowledge/${page}`}>Открыть страницу</Link></>}
          </p>
        </div>
      </section>
    </>
  )
}
