'use client'

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { motion } from 'motion/react'
import type { Work } from '@/content/works'
import { EASE_DRAWER, EASE_OUT } from '@/components/shell/motion'
import { MAX_IMAGE_BYTES, TYPE_LABEL, WORK_TYPES, workInput } from '@/lib/works'
import { createWork, deleteWork, updateWork, uploadWorkImage } from '@/server/works'
import { Cover, drawingOf } from './parts'
import { SiteCard } from './SiteCard'

type Lang = 'ru' | 'en'
const LANGS: Lang[] = ['ru', 'en']
const IMAGE_ERROR = 'Нужен PNG, JPG или WebP до 4 МБ'

type Draft = { title: Record<Lang, string>; summary: Record<Lang, string>; type: Work['type']; year: string; stack: string; link: string; showOnSite: boolean }

const toDraft = (w: Work | null): Draft =>
  w
    ? { title: { ...w.title }, summary: { ...w.summary }, type: w.type, year: String(w.year), stack: w.stack.join(', '), link: w.link ?? '', showOnSite: w.showOnSite }
    : { title: { ru: '', en: '' }, summary: { ru: '', en: '' }, type: 'web', year: String(new Date().getFullYear()), stack: '', link: '', showOnSite: true }

const toInput = (d: Draft) => ({
  title: d.title,
  summary: d.summary,
  type: d.type,
  year: d.year.trim() === '' ? NaN : Number(d.year),
  stack: d.stack.split(',').map((s) => s.trim()).filter(Boolean),
  link: d.link,
  showOnSite: d.showOnSite,
})

type Props = {
  work: Work | null // null — новая работа
  list: Work[]
  onSaved: (w: Work, isNew: boolean, note?: string) => void
  onDeleted: (id: string) => void
  onClose: () => void
}

export function WorkForm({ work, list, onSaved, onDeleted, onClose }: Props) {
  const isNew = !work
  const [d, setD] = useState(() => toDraft(work))
  const [lang, setLang] = useState<Lang>('ru')
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  useEffect(() => {
    const box = ref.current
    box?.querySelector<HTMLElement>('input[name="title"]')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key !== 'Tab' || !box) return
      const items = [...box.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea')].filter(
        (el) => el.getClientRects().length || (el as HTMLInputElement).type === 'file' || (el as HTMLInputElement).type === 'radio',
      )
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.documentElement.style.overflow = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onClose стабилен по смыслу; эффект ставится один раз
  }, [])

  const clear = (k: string) => setErrs((x) => ({ ...x, [k]: '' }))
  const text = (k: 'title' | 'summary') => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const v = e.target.value
    setD((p) => ({ ...p, [k]: { ...p[k], [lang]: v } }))
    clear(`${k}.${lang}`)
  }
  const plain = (k: 'year' | 'stack' | 'link') => (e: ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value
    setD((p) => ({ ...p, [k]: v }))
    clear(k)
  }

  const pickCover = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > MAX_IMAGE_BYTES || !['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) {
      setErrs((x) => ({ ...x, cover: IMAGE_ERROR }))
      e.target.value = ''
      return
    }
    clear('cover')
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setFormError('')
    const parsed = workInput.safeParse(toInput(d))
    if (!parsed.success) {
      const next: Record<string, string> = {}
      for (const i of parsed.error.issues) next[i.path.slice(0, 2).join('.').replace(/^(year|stack|link|type).*/, '$1')] ??= i.message
      setErrs(next)
      const first = Object.keys(next)[0]
      const l = first.split('.')[1] as Lang | undefined
      if (l && LANGS.includes(l)) setLang(l)
      requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    setBusy(true)
    let saved: Work
    try {
      saved = work ? await updateWork(work.id, toInput(d)) : await createWork(toInput(d))
    } catch {
      setBusy(false)
      setFormError('Не удалось сохранить. Проверьте поля и попробуйте ещё раз.')
      return
    }
    if (file) {
      const fd = new FormData()
      fd.set('id', saved.id)
      fd.set('file', file)
      try {
        saved = await uploadWorkImage(fd)
      } catch {
        onSaved(saved, isNew, 'Работа сохранена, обложку загрузить не удалось')
        return
      }
    }
    onSaved(saved, isNew)
  }

  const remove = async () => {
    if (!work) return
    if (!confirm) return setConfirm(true)
    setBusy(true)
    try {
      await deleteWork(work.id)
      onDeleted(work.id)
    } catch {
      setBusy(false)
      setFormError('Не удалось удалить работу.')
    }
  }

  const errText = (k: string) => errs[k] && <p className="field-error" data-field-error="">{errs[k]}</p>
  const inv = (k: string) => (errs[k] ? true : undefined)
  const drawing = drawingOf(list, work?.id ?? 'new', d.type)
  const card = {
    drawing,
    title: d.title[lang],
    summary: d.summary[lang],
    type: d.type,
    year: Number(d.year) || null,
    link: d.link.trim(),
    showOnSite: d.showOnSite,
    cover: work?.cover ?? 'site-0',
    coverPreview: preview,
  }

  return (
    <>
      <motion.div key="scrim" className="pf-scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE_OUT }} />
      <div className="pf-wf-layer" key="layer">
        <motion.div
          ref={ref}
          className="pf-wf"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wf-title"
          data-work-form=""
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.99, transition: { duration: 0.14, ease: EASE_OUT } }}
          transition={{ duration: 0.26, ease: EASE_DRAWER }}
        >
          <form noValidate onSubmit={submit}>
            <header className="pf-wf-head">
              <h2 id="wf-title">{isNew ? 'Новая работа' : 'Изменить работу'}</h2>
              <button type="button" className="icon-btn icon-btn-s" aria-label="Закрыть" onClick={onClose}>
                <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4l10 10M14 4 4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              </button>
            </header>
            <div className="pf-wf-body">
              <div className="pf-wf-fields">
                <div className="pf-seg" role="group" aria-label="Язык текстов">
                  {LANGS.map((l) => (
                    <button
                      key={l}
                      type="button"
                      data-lang={l}
                      aria-pressed={lang === l}
                      data-has-error={Boolean(errs[`title.${l}`] || errs[`summary.${l}`])}
                      onClick={() => setLang(l)}
                    >
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
                <div className="field" data-field="title">
                  <label htmlFor="wf-name">Название ({lang.toUpperCase()})</label>
                  <input id="wf-name" name="title" className="input" value={d.title[lang]} onChange={text('title')} maxLength={80} aria-invalid={inv(`title.${lang}`)} placeholder={lang === 'ru' ? 'Например, сайт для мастерской' : 'For example, a site for a workshop'} />
                  {errText(`title.${lang}`)}
                </div>
                <div className="field" data-field="summary">
                  <label htmlFor="wf-desc">Описание ({lang.toUpperCase()})</label>
                  <textarea id="wf-desc" name="summary" className="input" rows={3} maxLength={280} value={d.summary[lang]} onChange={text('summary')} aria-invalid={inv(`summary.${lang}`)} placeholder="Задача и результат в двух-трёх предложениях" />
                  <span className="pf-counter" aria-hidden="true">{d.summary[lang].length} / 280</span>
                  {errText(`summary.${lang}`)}
                </div>
                <fieldset className="field" data-field="type">
                  <legend>Тип</legend>
                  <div className="pf-kinds">
                    {WORK_TYPES.map((t) => (
                      <label key={t}>
                        <input type="radio" className="sr-only" name="type" value={t} checked={d.type === t} onChange={() => setD((p) => ({ ...p, type: t }))} />
                        <span>{TYPE_LABEL[t]}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="pf-two">
                  <div className="field" data-field="year">
                    <label htmlFor="wf-year">Год</label>
                    <input id="wf-year" name="year" type="number" inputMode="numeric" className="input" value={d.year} onChange={plain('year')} aria-invalid={inv('year')} />
                    {errText('year')}
                  </div>
                  <div className="field" data-field="stack">
                    <label htmlFor="wf-stack">Стек через запятую</label>
                    <input id="wf-stack" name="stack" className="input" value={d.stack} onChange={plain('stack')} placeholder="Next.js, Postgres" aria-invalid={inv('stack')} />
                    {errText('stack')}
                  </div>
                </div>
                <div className="field" data-field="link">
                  <label htmlFor="wf-url">Ссылка</label>
                  <input id="wf-url" name="link" type="url" inputMode="url" className="input" value={d.link} onChange={plain('link')} placeholder="https://" aria-invalid={inv('link')} />
                  {errText('link')}
                </div>
                <div className="field" data-field="cover">
                  <span className="f-label" id="wf-cover-l">Обложка</span>
                  <label className="pf-drop">
                    <span className="work-cover" aria-hidden="true"><Cover cover={work?.cover ?? 'site-0'} preview={preview} drawing={drawing} /></span>
                    <span>
                      <b>{preview || (work && work.cover.startsWith('/media/')) ? 'Заменить обложку' : 'Загрузить обложку'}</b>
                      <span className="small">PNG, JPG или WebP до 4 МБ</span>
                    </span>
                    <input type="file" name="cover" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-labelledby="wf-cover-l" onChange={pickCover} data-cover-input="" />
                  </label>
                  {errText('cover')}
                </div>
                <div className="pf-row" data-field="showOnSite">
                  <span id="wf-vis-l">
                    <b>Показывать на сайте</b>
                    <span className="small">Выключите, чтобы подготовить работу заранее</span>
                  </span>
                  <button type="button" className="switch" role="switch" data-form-visible="" aria-checked={d.showOnSite} aria-labelledby="wf-vis-l" onClick={() => setD((p) => ({ ...p, showOnSite: !p.showOnSite }))} />
                </div>
                {formError && <p className="pf-form-error" role="alert" data-form-error="">{formError}</p>}
              </div>
              <aside className="pf-wf-prev" aria-label="Превью карточки">
                <p className="label">Так увидят на сайте</p>
                <div data-work-preview=""><SiteCard w={card} /></div>
              </aside>
            </div>
            <footer className="pf-wf-foot">
              {work && (
                <button type="button" className="btn btn-secondary btn-sm pf-danger" data-delete="" disabled={busy} onClick={remove}>
                  {confirm ? 'Удалить без возврата' : 'Удалить работу'}
                </button>
              )}
              <span className="grow" />
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Отменить</button>
              <button type="submit" className="btn btn-primary btn-sm" data-save="" disabled={busy}>{isNew ? 'Добавить' : 'Сохранить'}</button>
            </footer>
          </form>
        </motion.div>
      </div>
    </>
  )
}
