'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { authClient } from '@/lib/auth-client'
import { startTotpSetup, type SetupResult } from '@/app/dashboard/login/actions'
import { ThemeSwitchView } from '@/components/theme/ThemeSwitch'
import { EASE_OUT } from '@/components/shell/motion'
import { MONOGRAM } from '@/config/site'
import { CodeInput } from './CodeInput'

// Вход владельца (макет design/mockups/10-login.html, без ключа доступа):
// пароль → код TOTP; если TOTP ещё не настроен — экран первой настройки (QR, резервные коды, код).

const DASHBOARD = '/dashboard'
const THEME_LABELS = { theme: 'Тема', themeSystem: 'Система', themeDark: 'Тёмная', themeLight: 'Светлая' }

const step = (dir = 1) => ({
  initial: { opacity: 0, x: 16 * dir },
  animate: { opacity: 1, x: 0, transition: { duration: 0.24, ease: EASE_OUT } },
  exit: { opacity: 0, x: -12 * dir, transition: { duration: 0.14, ease: EASE_OUT } },
})

const Icon = ({ children, size = 18 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)
const BACK = <path d="M12 4 6 10l6 6" />
const LOCK = (
  <>
    <rect x="4" y="9" width="12" height="8.5" rx="1.5" />
    <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
  </>
)
const PHONE = (
  <>
    <rect x="6" y="2.5" width="8" height="15" rx="2" />
    <path d="M9 14.5h2" />
  </>
)

const EMPTY_CODES = Array<string>(10).fill('')

type Failure = { status: number; code?: string; retryAfter: number | null }

// Better Auth отвечает 429 и X-Retry-After при превышении лимита (5 попыток в минуту).
async function call<T>(run: (onError: (ctx: { response: Response }) => void) => Promise<{ data: T | null; error: { status: number; code?: string } | null }>) {
  let retryAfter: number | null = null
  const { data, error } = await run(({ response }) => {
    const v = Number(response?.headers.get('x-retry-after'))
    retryAfter = Number.isFinite(v) && v > 0 ? v : null
  }).catch(() => ({ data: null, error: { status: 0 } as { status: number; code?: string } })) // нет сети: fetch бросает исключение
  if (error) return { data: null, failure: { status: error.status, code: error.code, retryAfter } satisfies Failure }
  return { data, failure: null }
}

function tooMany(f: Failure) {
  if (!f.retryAfter) return 'Слишком много попыток. Повторите через минуту.'
  // Блокировка аккаунта длится 15 минут: секундами это нечитаемо.
  const wait = f.retryAfter > 120 ? `${Math.ceil(f.retryAfter / 60)} мин.` : `${f.retryAfter} с.`
  return `Слишком много попыток. Повторите через ${wait}`
}

// Неверными данными называем только отказ по данным. Сбой сервера и чужой адрес — отдельные причины, пароль ни при чём.
function signInError(f: Failure) {
  if (f.status === 429) return tooMany(f)
  if (f.status === 400 || f.status === 401) return 'Неверная почта или пароль'
  if (f.status === 403) return 'Сайт открыт не по основному адресу или адрес не совпадает с BETTER_AUTH_URL'
  return serverError(f)
}
const serverError = (f: Failure) => (f.status ? `Сервер не отвечает как надо (ошибка ${f.status}). Пароль ни при чём, попробуйте позже` : 'Нет связи с сервером')

function PasswordStep({ onTotp, onSetup }: { onTotp: () => void; onSetup: (password: string) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pwRef = useRef<HTMLInputElement>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email || !password) {
      setError('Введите почту и пароль')
      pwRef.current?.focus()
      return
    }
    setBusy(true)
    const { data, failure } = await call((onError) => authClient.signIn.email({ email, password }, { onError }))
    setBusy(false)
    if (failure) {
      setError(signInError(failure))
      pwRef.current?.focus()
      return
    }
    if (data && 'twoFactorRedirect' in data && data.twoFactorRedirect) onTotp()
    else onSetup(password)
  }

  return (
    <motion.form className="step" data-step="password" noValidate onSubmit={submit} {...step(-1)}>
      <h2 className="step-title">Вход</h2>
      <div className="field">
        <label htmlFor="email">Почта</label>
        <input id="email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} />
      </div>
      <div className="field">
        <label htmlFor="pw">Пароль</label>
        <div className="pw-wrap">
          <input
            id="pw"
            ref={pwRef}
            className="input"
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            aria-invalid={!!error}
            aria-describedby={error ? 'pw-err' : undefined}
            onChange={(e) => { setPassword(e.target.value); setError('') }}
          />
          <button type="button" className="pw-eye" aria-label={show ? 'Скрыть пароль' : 'Показать пароль'} aria-pressed={show} onClick={() => setShow((s) => !s)}>
            <Icon>
              <path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z" />
              <circle cx="10" cy="10" r="2.2" />
              {show && <path d="M3.5 3.5l13 13" />}
            </Icon>
          </button>
        </div>
        {error && (
          <p className="field-error" id="pw-err" data-field-error="" role="alert">
            {error}
          </p>
        )}
      </div>
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? 'Проверяем…' : 'Войти'}
      </button>
      <p className="step-foot">После пароля попросим код из приложения-аутентификатора.</p>
    </motion.form>
  )
}

function useVerify(onRestart: () => void) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const verify = async (kind: 'totp' | 'backup', code: string, after?: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    const { failure } = await call((onError) =>
      kind === 'totp'
        ? authClient.twoFactor.verifyTotp({ code }, { onError })
        : authClient.twoFactor.verifyBackupCode({ code }, { onError }),
    )
    if (!failure) {
      setOk(true)
      await after?.()
      router.replace(DASHBOARD)
      return
    }
    setBusy(false)
    setAttempt((n) => n + 1)
    if (failure.status === 429) return setError(tooMany(failure))
    // Срок cookie второго шага (10 минут) истёк или попытки на неё кончились: нужен пароль заново.
    if (failure.code === 'INVALID_TWO_FACTOR_COOKIE' || failure.code === 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE') return onRestart()
    if (!failure.status || failure.status >= 500) return setError(serverError(failure))
    setError(kind === 'totp' ? 'Неверный код. Введите новый из приложения.' : 'Неверный резервный код.')
  }
  return { error, ok, busy, attempt, verify }
}

function CodeStatus({ error, ok }: { error: string; ok: boolean }) {
  return (
    <>
      {error && (
        <p className="field-error" data-code-error="" role="alert">
          {error}
        </p>
      )}
      {ok && (
        <p className="code-ok" role="status">
          Код принят, открываем кабинет
        </p>
      )}
    </>
  )
}

function TotpStep({ onBack }: { onBack: () => void }) {
  const [backup, setBackup] = useState(false)
  const [backupCode, setBackupCode] = useState('')
  const { error, ok, busy, attempt, verify } = useVerify(onBack)

  return (
    <motion.div className="step" data-step="totp" {...step(1)}>
      <button type="button" className="back" onClick={onBack}>
        <Icon>{BACK}</Icon>Назад
      </button>
      {backup ? (
        <form className="step-inner" onSubmit={(e) => { e.preventDefault(); if (backupCode.trim()) verify('backup', backupCode.trim()) }}>
          <h2 className="step-title">Резервный код</h2>
          <p id="backup-hint">Один из 10 кодов, сохранённых при настройке. Каждый работает один раз.</p>
          <div className="field">
            <label htmlFor="backup">Код</label>
            <input id="backup" className="input mono" autoComplete="one-time-code" autoCapitalize="off" spellCheck={false} value={backupCode}
              aria-invalid={!!error} aria-describedby="backup-hint" onChange={(e) => setBackupCode(e.target.value)} />
          </div>
          <CodeStatus error={error} ok={ok} />
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || ok}>Войти</button>
        </form>
      ) : (
        <>
          <h2 className="step-title">Код из приложения</h2>
          <p id="code-hint">Откройте приложение-аутентификатор и введите 6 цифр для «Кабинета». Код обновляется каждые 30 секунд.</p>
          <CodeInput describedBy="code-hint" invalid={!!error} disabled={busy || ok} key={attempt} shake={attempt > 0} onComplete={(code) => verify('totp', code)} />
          <CodeStatus error={error} ok={ok} />
        </>
      )}
      <p className="step-foot">
        {backup ? 'Телефон рядом? ' : 'Телефона нет под рукой? '}
        <button type="button" className="text-btn" onClick={() => setBackup((b) => !b)}>
          {backup ? 'Ввести код из приложения' : 'Ввести резервный код'}
        </button>
      </p>
    </motion.div>
  )
}

function SetupStep({ password, onBack }: { password: string; onBack: () => void }) {
  const [setup, setSetup] = useState<SetupResult | null>(null)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const { error, ok, busy, attempt, verify } = useVerify(onBack)

  useEffect(() => {
    let live = true
    startTotpSetup(password).then((r) => live && setSetup(r), () => live && setSetup({ ok: false, error: 'session' }))
    return () => { live = false }
  }, [password])

  if (setup && !setup.ok) {
    const text = setup.error === 'enabled' ? 'Второй фактор уже настроен. Войдите заново с кодом.' : 'Не удалось начать настройку. Войдите заново.'
    return (
      <motion.div className="step" data-step="setup" {...step(1)}>
        <h2 className="step-title">Настройка входа</h2>
        <p className="field-error" role="alert">{text}</p>
        <button type="button" className="btn btn-secondary btn-block" onClick={onBack}>К паролю</button>
      </motion.div>
    )
  }

  const ready = setup?.ok ? setup : null
  return (
    <motion.div className="step" data-step="setup" aria-busy={!ready} {...step(1)}>
      <button type="button" className="back" onClick={onBack}>
        <Icon>{BACK}</Icon>Назад
      </button>
      <h2 className="step-title">Первая настройка</h2>
      <p>Отсканируйте QR в приложении-аутентификаторе (Google Authenticator, 1Password, Aegis). Без кода из него войти будет нельзя.</p>
      <div className="setup-qr">
        {ready ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URI из сервера, оптимизация не нужна
          <img src={ready.qr} width={168} height={168} alt="QR-код для приложения-аутентификатора" data-totp-qr="" />
        ) : (
          <span className="bone" style={{ width: 168, height: 168, borderRadius: 14 }} aria-hidden="true" />
        )}
        <div className="setup-key">
          <span className="f-label">Ключ для ручного ввода</span>
          <code className="mono" data-totp-secret="">{ready?.secret ?? '…'}</code>
        </div>
      </div>
      <fieldset className="field">
        <legend className="f-label">Резервные коды</legend>
        <p className="small">Сохраните их в менеджере паролей. Каждый код открывает вход один раз, если телефона нет под рукой.</p>
        <ol className="backup-codes mono" data-backup-codes="">
          {(ready?.backupCodes ?? EMPTY_CODES).map((c, i) => (
            <li key={i}>{c || <span className="bone" style={{ width: '9ch', height: 14 }} />}</li>
          ))}
        </ol>
        <div className="setup-row">
          <button type="button" className="btn btn-secondary btn-sm" disabled={!ready}
            onClick={async () => { if (ready) { await navigator.clipboard.writeText(ready.backupCodes.join('\n')); setCopied(true) } }}>
            {copied ? 'Скопировано' : 'Скопировать коды'}
          </button>
          <label className="check">
            <input type="checkbox" checked={saved} disabled={!ready} onChange={(e) => setSaved(e.target.checked)} />
            Я сохранил коды
          </label>
        </div>
      </fieldset>
      <div className="field">
        <span className="f-label" id="setup-hint">Код из приложения</span>
        <CodeInput describedBy="setup-hint" invalid={!!error} disabled={!saved || busy || ok} key={attempt} shake={attempt > 0} autoFocus={false}
          // После включения TOTP старые сессии (вошедшие одним паролем) больше не нужны: оставляем только эту.
          onComplete={(code) => verify('totp', code, () => authClient.revokeOtherSessions())} />
        <CodeStatus error={error} ok={ok} />
      </div>
    </motion.div>
  )
}

type Step = { name: 'password' } | { name: 'totp' } | { name: 'setup'; password: string }

export function LoginScreen() {
  const [cur, setCur] = useState<Step>({ name: 'password' })
  const toPassword = () => setCur({ name: 'password' })

  return (
    <MotionConfig reducedMotion="user">
      <main className="login" data-login="">
        <div className="login-aside">
          <Link className="mark" href="/" aria-label="На сайт" prefetch={false}>
            {MONOGRAM}
          </Link>
          <h1 className="login-title">
            Личный <em className="hl">кабинет</em>
          </h1>
          <p className="lead">Документы, заметки и портфолио. Вход только для владельца.</p>
          <ul className="login-facts">
            <li><Icon>{PHONE}</Icon>Пароль и код из приложения</li>
            <li><Icon>{LOCK}</Icon>Документы зашифрованы</li>
          </ul>
        </div>
        <div className="card">
          <AnimatePresence mode="wait" initial={false}>
            {cur.name === 'password' && (
              <PasswordStep key="password" onTotp={() => setCur({ name: 'totp' })} onSetup={(password) => setCur({ name: 'setup', password })} />
            )}
            {cur.name === 'totp' && <TotpStep key="totp" onBack={toPassword} />}
            {cur.name === 'setup' && <SetupStep key="setup" password={cur.password} onBack={toPassword} />}
          </AnimatePresence>
        </div>
        <footer className="login-foot">
          <Link className="link" href="/" prefetch={false}>
            Вернуться на сайт
          </Link>
          <ThemeSwitchView labels={THEME_LABELS} />
        </footer>
      </main>
    </MotionConfig>
  )
}
