'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useOrderLink } from '@/components/shell/OrderLinkContext'
import { tgUsername } from '@/config/site'
import { LEAD_KINDS, LEAD_LIMITS, leadInput } from '@/lib/leads'
import { buildOrderLink, ORDER_TASK_MAX, orderMessage, trackOrderClick } from '@/lib/order-link'
import { orderHref } from '@/lib/site-settings'
import { useLaunchPlane } from './LandingRoot'

const FIELDS = ['name', 'contact', 'consent'] as const
type Field = (typeof FIELDS)[number]
type State = { step: 'edit' | 'sending' | 'done' } | { step: 'opened'; href: string } | { step: 'fail'; reason: 'server' | 'rate' | 'invalid' }

const noop = () => () => {}

// Форма заявки в двух режимах (LEADS_STORE). store: POST /api/leads. Иначе сервер не получает ничего:
// после проверки полей браузер сам открывает ссылку заказа с готовым сообщением.
// Поля неуправляемые, поэтому при ошибке всё введённое остаётся.
export function LeadForm({ store }: { store: boolean }) {
  const t = useTranslations('home.ask')
  const common = useTranslations('common')
  const locale = useLocale()
  const link = useOrderLink()
  const launchPlane = useLaunchPlane()
  const [state, setState] = useState<State>({ step: 'edit' })
  const [bad, setBad] = useState<Field[]>([])
  const done = useRef<HTMLDivElement>(null)
  // До гидрации кнопка выключена: иначе ранний клик отправил бы форму браузером и потерял текст.
  const ready = useSyncExternalStore(noop, () => true, () => false)

  useEffect(() => {
    if (state.step === 'done' || state.step === 'opened') done.current?.focus()
  }, [state.step])

  // Открывать прямо в обработчике нажатия: после await iPhone блокирует новое окно.
  function openOrder(href: string) {
    trackOrderClick()
    window.open(href, '_blank', 'noopener')
  }

  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    setBad(name ? [] : ['name'])
    if (!name) return form.querySelector<HTMLElement>('[name="name"]')?.focus()
    const message = orderMessage(t.raw('message'), { kind: t(`kinds.${data.get('kind') as (typeof LEAD_KINDS)[number]}`), name, task: String(data.get('task') ?? '') })
    const href = orderHref(link, message, tgUsername)
    openOrder(href)
    setState({ step: 'opened', href })
    launchPlane()
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (state.step === 'sending') return
    const form = e.currentTarget
    const data = new FormData(form)
    const input = {
      kind: data.get('kind'),
      name: data.get('name'),
      contact: data.get('contact'),
      task: data.get('task'),
      consent: data.get('consent') === 'on',
      locale,
      website: data.get('website'),
    }
    const issues = leadInput.safeParse(input).error?.issues ?? []
    const wrong = FIELDS.filter((f) => issues.some((i) => i.path[0] === f))
    setBad(wrong)
    if (wrong.length) return form.querySelector<HTMLElement>(`[name="${wrong[0]}"]`)?.focus()
    // Заполненную ловушку клиент не разбирает: заявка уходит как есть, решает сервер.
    setState({ step: 'sending' })
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(15_000),
      })
      if (res.status === 201) {
        setState({ step: 'done' })
        launchPlane()
      } else setState({ step: 'fail', reason: res.status === 429 ? 'rate' : res.status === 400 ? 'invalid' : 'server' })
    } catch {
      setState({ step: 'fail', reason: 'server' })
    }
  }

  const error = (field: Field) => (
    <p className="err" id={`err-${field}`} hidden={!bad.includes(field)}>
      {t(`errors.${field}`)}
    </p>
  )
  const invalid = (field: Field) => ({ 'aria-invalid': bad.includes(field), 'aria-describedby': bad.includes(field) ? `err-${field}` : undefined })
  const sending = state.step === 'sending'
  // Документы открываются в новой вкладке: переход в этой же стёр бы введённое.
  const doc = (path: 'privacy' | 'terms', chunks: React.ReactNode) => (
    <a className="lnk" href={`/${locale}/${path}`} target="_blank" rel="noopener">{chunks}</a>
  )
  // Ссылка из настроек ведёт не в Telegram: текст в неё не подставить, открываем как есть.
  const url = link?.kind === 'url'
  const hint = !store && !url
  const telegram = link?.kind === 'telegram' ? link.username : tgUsername

  // method="dialog" без хранения: даже если скрипт не сработает, браузер не отправит поля на сервер.
  return (
    <form className="panel" data-glass="0" id="form" method={store ? 'post' : 'dialog'} noValidate onSubmit={store ? submit : send}>
      {state.step === 'opened' ? (
        <div className="done" tabIndex={-1} ref={done} data-lead-done="">
          <h3>{t(url ? 'offDoneTitleUrl' : 'offDoneTitle')}</h3>
          <p>{t(url ? 'offDoneTextUrl' : 'offDoneText')}</p>
          <button type="button" className="lbtn" data-order="" onClick={() => openOrder(state.href)}>
            {t('again')}
          </button>
        </div>
      ) : state.step === 'done' ? (
        <div className="done" tabIndex={-1} ref={done} data-lead-done="">
          <h3>{t('doneTitle')}</h3>
          <p>{t('doneText')}</p>
        </div>
      ) : (
        <>
          <fieldset>
            <legend>{t('kindLegend')}</legend>
            <div className="kind">
              {LEAD_KINDS.map((kind) => (
                <label key={kind}>
                  <input type="radio" name="kind" value={kind} defaultChecked={kind === 'site'} />
                  {t(`kinds.${kind}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className={store ? 'two' : undefined}>
            <div>
              <label className="l" htmlFor="nm">{t('name')}</label>
              <input className="inp" id="nm" name="name" autoComplete="name" maxLength={LEAD_LIMITS.name} {...invalid('name')} />
              {error('name')}
            </div>
            {store && (
              <div>
                <label className="l" htmlFor="ct">{t('contact')}</label>
                <input className="inp" id="ct" name="contact" autoComplete="off" maxLength={LEAD_LIMITS.contact} {...invalid('contact')} />
                {error('contact')}
              </div>
            )}
          </div>
          <div>
            <label className="l" htmlFor="tx">{t('task')}</label>
            <textarea className="inp" id="tx" name="task" maxLength={store ? LEAD_LIMITS.task : ORDER_TASK_MAX} aria-describedby={hint ? 'tx-hint' : undefined} />
            {hint && <p className="hint" id="tx-hint">{t('taskHint', { max: ORDER_TASK_MAX })}</p>}
          </div>
          {store && (
            <>
              <div className="trap" aria-hidden="true">
                <label>
                  {t('trap')}
                  <input name="website" tabIndex={-1} autoComplete="off" />
                </label>
              </div>
              <div>
                <label className="ok">
                  <input type="checkbox" id="ag" name="consent" {...invalid('consent')} />
                  <span>
                    {t.rich('consent', {
                      // новая вкладка: переход в этой же стёр бы введённое
                      privacy: (chunks) => doc('privacy', chunks),
                      terms: (chunks) => doc('terms', chunks),
                    })}
                  </span>
                </label>
                {error('consent')}
              </div>
            </>
          )}
          {state.step === 'fail' && (
            <div className="fail" role="alert" data-lead-fail="">
              <p className="err">{t(`fail.${state.reason}`)}</p>
            </div>
          )}
          <div className="acts">
            <button className="lbtn send" type="submit" disabled={!ready || sending} aria-busy={sending}>
              {sending ? t('sending') : t('send')}
            </button>
            {store && (
              <a className="lbtn line" data-order="" href={buildOrderLink(telegram, common('orderText'))} target="_blank" rel="noopener" onClick={trackOrderClick}>
                {t('telegram')}
              </a>
            )}
          </div>
          {!store && (
            <p className="offnote">
              {t(url ? 'offNoteUrl' : 'offNote')}
              <br />
              {doc('privacy', common('privacyShort'))}
              {doc('terms', common('termsShort'))}
            </p>
          )}
          <p className="nojs">
            {t('nojs')}{' '}
            <a className="lnk" href={orderHref(link, common('orderText'), tgUsername)}>{t('telegram')}</a>
          </p>
        </>
      )}
    </form>
  )
}
