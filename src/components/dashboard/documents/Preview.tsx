'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { motion } from 'motion/react'
import { CAT_LABEL, EXT_LABEL, fmtDate, fmtSize, SITE_LOCALES, type DocItem, type SiteLocale } from '@/lib/documents'
import { EASE_DRAWER } from '@/components/shell/motion'
import { Ico } from './parts'

type Props = {
  doc: DocItem
  drawer: boolean
  onClose: (refocus: boolean) => void
  onRename: (name: string) => Promise<void>
  onDelete: () => Promise<void>
  onSite: (on: boolean, locale: SiteLocale) => Promise<void>
}

const errText = (e: unknown) => (e instanceof Error && e.message.length < 80 ? e.message : 'Не получилось, попробуйте ещё раз')

export function Preview({ doc, drawer, onClose, onRename, onDelete, onSite }: Props) {
  const ref = useRef<HTMLElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const renBtn = useRef<HTMLButtonElement>(null)
  const delBtn = useRef<HTMLButtonElement>(null)
  const cancelBtn = useRef<HTMLButtonElement>(null)
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [lang, setLang] = useState<SiteLocale>(doc.locale ?? 'ru')
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  // Панель переиспользуется при выборе другого документа: сбрасываем режимы через key в родителе.
  useEffect(() => {
    if (drawer) closeBtn.current?.focus()
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current(true)
        return
      }
      if (!drawer || e.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled]), input, a[href], iframe')]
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
    return () => document.removeEventListener('keydown', onKey)
  }, [drawer])
  useEffect(() => {
    if (confirming) cancelBtn.current?.focus()
  }, [confirming])

  const stop = (e: KeyboardEvent, fn: () => void) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      fn()
    }
  }
  const endRename = () => {
    setRenaming(false)
    setErr('')
    requestAnimationFrame(() => renBtn.current?.focus())
  }
  const endConfirm = () => {
    setConfirming(false)
    requestAnimationFrame(() => delBtn.current?.focus())
  }
  const run = async (fn: () => Promise<void>, after?: () => void) => {
    setBusy(true)
    setErr('')
    try {
      await fn()
      after?.()
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = String(new FormData(e.currentTarget).get('docname') ?? '').trim()
    if (!v) return setErr('Введите название файла')
    run(() => onRename(v), endRename)
  }

  const src = `/api/documents/${doc.id}`
  const isPdf = doc.mime === 'application/pdf'

  return (
    <motion.section
      ref={ref}
      className={`pv ${drawer ? 'glass' : ''}`}
      data-doc-preview=""
      data-doc-id={doc.id}
      role={drawer ? 'dialog' : 'region'}
      aria-modal={drawer ? 'true' : undefined}
      aria-label="Предпросмотр документа"
      initial={{ opacity: 0, x: drawer ? 24 : 8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.22, ease: EASE_DRAWER }}
    >
      <div className="pv-top">
        <p className="label">
          <Ico n="file" size={16} />
          Предпросмотр
        </p>
        <button ref={closeBtn} type="button" className="icon-btn icon-btn-s" data-doc-close="" aria-label="Закрыть предпросмотр" onClick={() => onClose(true)}>
          <Ico n="close" size={16} />
        </button>
      </div>
      <div className="pv-paper">
        {isPdf ? (
          // Изоляция — заголовком ответа CSP: sandbox. Атрибут sandbox у iframe не ставим: с ним Chrome
          // не открывает PDF вовсе (проверено, shots/task6-pdf-sandbox-check.png), а CSP sandbox просмотрщику не мешает.
          <iframe className="pv-frame" src={src} title={`Документ: ${doc.name}`} data-doc-frame="" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- файл расшифровывается по запросу, оптимизатор картинок здесь не нужен
          <img className="pv-img" src={src} alt={`Документ: ${doc.name}`} data-doc-img="" />
        )}
      </div>
      {renaming ? (
        <form className="rename" onSubmit={submit} onKeyDown={(e) => stop(e, endRename)} noValidate>
          <div className="field">
            <label htmlFor="docname">Новое название</label>
            <input
              id="docname"
              name="docname"
              className="input"
              defaultValue={doc.name}
              autoFocus
              autoComplete="off"
              maxLength={200}
              aria-invalid={err ? 'true' : undefined}
              aria-describedby={err ? 'docname-err' : undefined}
            />
            {err && (
              <p className="field-error" id="docname-err" data-field-error="">
                {err}
              </p>
            )}
          </div>
          <div className="pv-actions">
            <button type="submit" className="btn btn-solid btn-sm" data-rename-save="" disabled={busy}>
              Сохранить
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={endRename}>
              Отмена
            </button>
          </div>
        </form>
      ) : (
        <h2 className="pv-title" data-doc-title="">
          {doc.name}
        </h2>
      )}
      <dl className="pv-meta" data-doc-meta="">
        <dt>Тип</dt>
        <dd>{EXT_LABEL[doc.mime] ?? doc.mime}</dd>
        <dt>Размер</dt>
        <dd>{fmtSize(doc.size)}</dd>
        <dt>Загружен</dt>
        <dd>{fmtDate(doc.createdAt)}</dd>
        <dt>Раздел</dt>
        <dd>{CAT_LABEL[doc.category]}</dd>
        <dt>Шифрование</dt>
        <dd>AES-256-GCM</dd>
      </dl>
      <p className="enc-note">
        <Ico n="lock" size={16} />
        <span>
          <b>Название тоже зашифровано.</b> В хранилище и в базе лежит только шифртекст.
        </span>
      </p>
      {doc.category === 'resume' &&
        (isPdf ? (
          <div className="site-row">
            <span id={`site-l-${doc.id}`}>
              <b>Показывать на сайте</b>
              <span className="small">Страница «Резюме», версия {lang.toUpperCase()}</span>
            </span>
            <span className="site-lang">
              <span className="seg seg-s" role="group" aria-label="Язык версии">
                {SITE_LOCALES.map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={lang === l}
                    data-resume-locale={l}
                    disabled={busy}
                    onClick={() => {
                      setLang(l)
                      if (doc.showOnSite && l !== doc.locale) run(() => onSite(true, l))
                    }}
                  >
                    {l.toUpperCase()}
                  </button>
                ))}
              </span>
              <button
                type="button"
                role="switch"
                className="switch"
                data-resume-visible=""
                aria-checked={doc.showOnSite ? 'true' : 'false'}
                aria-labelledby={`site-l-${doc.id}`}
                disabled={busy}
                onClick={() => run(() => onSite(!doc.showOnSite, lang))}
              />
            </span>
          </div>
        ) : (
          <p className="small">На сайт можно поставить только PDF.</p>
        ))}
      {err && !renaming && (
        <p className="field-error" role="alert">
          {err}
        </p>
      )}
      {confirming ? (
        <div className="confirm" role="alertdialog" aria-labelledby="del-t" data-delete-confirm="" onKeyDown={(e) => stop(e, endConfirm)}>
          <p id="del-t">Удалить «{doc.name}»? Файл и его ключ шифрования исчезнут без возврата.</p>
          <div className="pv-actions">
            <button ref={cancelBtn} type="button" className="btn btn-secondary btn-sm" onClick={endConfirm}>
              Отмена
            </button>
            <button type="button" className="btn btn-danger btn-sm" data-delete-yes="" disabled={busy} onClick={() => run(onDelete)}>
              Удалить
            </button>
          </div>
        </div>
      ) : (
        <div className="pv-actions">
          <a className="btn btn-secondary btn-sm" data-doc-download="" href={`${src}?download=1`} download>
            <Ico n="down" size={16} />
            Скачать
          </a>
          <button ref={renBtn} type="button" className="btn btn-secondary btn-sm" data-doc-rename="" aria-expanded={renaming} onClick={() => setRenaming(true)}>
            <Ico n="pen" size={16} />
            Переименовать
          </button>
          <button ref={delBtn} type="button" className="btn btn-quiet btn-sm" data-doc-delete="" onClick={() => setConfirming(true)}>
            <Ico n="trash" size={16} />
            Удалить
          </button>
        </div>
      )}
    </motion.section>
  )
}
