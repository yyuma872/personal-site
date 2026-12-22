'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { copySecret } from '@/lib/vault/browser'
import { normalizeCode, type WrapKind } from '@/lib/vault/crypto'
import { passwordStrength } from '@/lib/vault/password'
import { VaultInput } from './inputs'
import { useVault, vault } from './useVault'

type Pending = { code: string; commit: () => Promise<void> }
const ERRORS: Record<string, string> = {
  exists: 'Сейф уже создан в другой вкладке или на другом устройстве. Откройте его тем паролем.',
  changed: 'Пароль сейфа только что сменили в другом месте. Начните заново.',
  params: 'Сервер прислал неверные параметры сейфа. Пароль не использован, вход остановлен.',
  absent: 'Сейф не найден на сервере.',
}
const explain = (e: unknown, wrong: string) => {
  const code = (e as { code?: string }).code
  return code === 'wrong' ? wrong : (ERRORS[code ?? ''] ?? 'Не получилось связаться с сервером. Попробуйте ещё раз.')
}

const LEVELS = ['Нужно не меньше 12 знаков', 'Легко подобрать, добавьте слов или знаков', 'Годится', 'Крепкий']

function NewPassword({ onSubmit, busy, label, autoFocus }: { onSubmit: (password: string) => void; busy: boolean; label: string; autoFocus?: boolean }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [checked, setChecked] = useState(false)
  const level = passwordStrength(password)
  const same = password === again
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setChecked(true)
    if (level > 1 && same) onSubmit(password)
  }
  return (
    <form className="v-form" onSubmit={submit}>
      <VaultInput label="Новый мастер-пароль" value={password} onChange={setPassword} disabled={busy} autoFocus={autoFocus} error={checked && level < 2 ? LEVELS[level] : undefined} />
      <div className="v-meter" data-level={password ? level : undefined} data-strength="">
        <i /><i /><i />
        <span aria-live="polite">{password ? LEVELS[level] : 'Удобнее всего фраза от четырёх слов'}</span>
      </div>
      <VaultInput label="Ещё раз" value={again} onChange={setAgain} disabled={busy} error={checked && !same ? 'Пароли не совпадают' : undefined} />
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Шифруем…' : label}</button>
    </form>
  )
}

// Код показывается один раз. Пока последняя группа не введена, на сервер ничего не записано.
function CodeStep({ pending, note, onDone, onFail }: { pending: Pending; note: string; onDone?: () => void; onFail: (e: string) => void }) {
  const groups = pending.code.split('-')
  const [last, setLast] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (normalizeCode(last) !== groups.at(-1)) return setError('Не совпадает с последней группой кода')
    setBusy(true)
    setError('')
    try {
      await pending.commit()
      onDone?.()
    } catch (err) {
      if (['exists', 'changed'].includes((err as { code?: string }).code ?? '')) onFail(explain(err, ''))
      // Ответ мог потеряться уже после записи; повтор с тем же кодом безопасен.
      else setError('Нет ответа от сервера. Код ещё не подтверждён: не закрывайте окно и нажмите ещё раз.')
      setBusy(false)
    }
  }
  const copy = () => copySecret(pending.code).then(() => setCopied('Скопировано. Через 30 секунд очистим буфер, если браузер разрешит.'), () => setCopied('Браузер не дал скопировать, перепишите код.'))
  return (
    <form className="v-form" onSubmit={submit}>
      <p className="v-lead">Код восстановления. Показываем один раз: запишите на бумаге или в месте, где нет самого пароля.</p>
      <code className="v-code" data-recovery-code="" aria-label="Код восстановления">{groups.map((g, i) => <span key={i}>{g}</span>)}</code>
      <div className="v-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>Скопировать</button>
        <span className="v-hint" aria-live="polite">{copied}</span>
      </div>
      <VaultInput label="Введите последнюю группу кода" value={last} onChange={(v) => { setLast(v); setError('') }} masked={false} maxLength={8} disabled={busy} error={error || undefined} hint={note} />
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Код сохранён'}</button>
    </form>
  )
}

export function SetupForm() {
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const prepare = async (password: string) => {
    setBusy(true)
    setError('')
    try {
      setPending(await vault.prepare(password))
    } catch (e) {
      setError(explain(e, ''))
    }
    setBusy(false)
  }
  const failed = (e: string) => {
    setPending(null)
    setError(e)
    void vault.load()
  }
  if (pending) return <CodeStep pending={pending} note="Сейф создастся после этого шага." onFail={failed} />
  return (
    <>
      <p className="v-lead">Один мастер-пароль на все защищённые записи. Они шифруются в этом браузере, сервер хранит только шифр.</p>
      <p className="v-warn" data-vault-warning=""><b>Забыли и пароль, и код восстановления: записи не вернуть.</b> Их не сможет открыть никто, в том числе разработчик сайта.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <NewPassword onSubmit={prepare} busy={busy} label="Дальше" autoFocus />
    </>
  )
}

// Смена мастер-пароля: по текущему паролю или по коду восстановления. Выдаёт новый код.
export function ChangeForm({ by: initial, onDone, onBack }: { by: WrapKind; onDone?: () => void; onBack?: () => void }) {
  const [by, setBy] = useState(initial)
  const [secret, setSecret] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const prepare = async (password: string) => {
    setBusy(true)
    setError('')
    try {
      setPending(await vault.prepareChange(by, secret, password))
      setSecret('')
    } catch (e) {
      setError(explain(e, by === 'password' ? 'Текущий пароль не подошёл' : 'Код восстановления не подошёл'))
    }
    setBusy(false)
  }
  if (pending) return <CodeStep pending={pending} note="Новый пароль и код начнут действовать после этого шага, старые перестанут." onDone={onDone} onFail={(e) => { setPending(null); setError(e) }} />
  const swap = (next: WrapKind) => { setBy(next); setSecret(''); setError('') }
  return (
    <>
      <VaultInput key={by} label={by === 'password' ? 'Текущий мастер-пароль' : 'Код восстановления'} value={secret} onChange={(v) => { setSecret(v); setError('') }} masked={by === 'password'} disabled={busy} autoFocus error={error || undefined} />
      {!onBack && (
        <button type="button" className="text-btn v-swap" disabled={busy} onClick={() => swap(by === 'password' ? 'recovery' : 'password')}>
          {by === 'password' ? 'Ввести код восстановления вместо пароля' : 'Ввести текущий пароль вместо кода'}
        </button>
      )}
      <p className="small">Если старый пароль мог кто-то узнать, смените и сами пароли и ключи в записях: копию, открытую раньше, новый мастер-пароль не закроет.</p>
      <NewPassword onSubmit={prepare} busy={busy} label="Сменить пароль" />
      {onBack && <button type="button" className="text-btn v-swap" disabled={busy} onClick={onBack}>Назад</button>}
    </>
  )
}

function UnlockForm({ onForgot }: { onForgot: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password) return setError('Введите мастер-пароль')
    setBusy(true)
    setError('')
    try {
      await vault.unlock(password)
    } catch (err) {
      setError(explain(err, 'Пароль не подошёл'))
    }
    setBusy(false)
  }
  return (
    <form className="v-form" onSubmit={submit}>
      <VaultInput label="Мастер-пароль" value={password} onChange={(v) => { setPassword(v); setError('') }} disabled={busy} autoFocus error={error || undefined} />
      <div className="v-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Открываем…' : 'Открыть сейф'}</button>
        <button type="button" className="text-btn" disabled={busy} onClick={onForgot}>Забыли пароль?</button>
      </div>
    </form>
  )
}

/** Всё, что показывается, пока сейф закрыт: создание (если разрешено), вход, восстановление. */
export function VaultGate({ canSetup }: { canSetup: boolean }) {
  const { status } = useVault()
  const [forgot, setForgot] = useState(false)
  useEffect(() => void vault.load(), [])
  if (status === 'idle' || status === 'loading' || status === 'open') return <div className="v-wait" aria-busy="true" />
  if (!window.crypto?.subtle) return <p className="field-error" role="alert">Сейф работает только по HTTPS: в этом браузере или по этому адресу шифрование недоступно.</p>
  if (status === 'failed')
    return (
      <div className="v-form">
        <p className="field-error" role="alert">Не получилось связаться с сервером.</p>
        <button type="button" className="btn btn-secondary" onClick={() => vault.load()}>Ещё раз</button>
      </div>
    )
  if (status === 'absent') return canSetup ? <SetupForm /> : <p className="field-error" role="alert">Сейф не найден на сервере, хотя запись есть. Скорее всего, база восстановлена не целиком.</p>
  return forgot ? (
    <>
      <p className="v-lead">Введите код восстановления и придумайте новый мастер-пароль. Если кода нет, записи не вернуть.</p>
      <ChangeForm by="recovery" onBack={() => setForgot(false)} />
    </>
  ) : (
    <UnlockForm onForgot={() => setForgot(true)} />
  )
}
