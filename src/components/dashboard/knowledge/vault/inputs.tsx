'use client'

import { useId, useState, type InputHTMLAttributes } from 'react'
import { IconEye } from '../icons'

// Поля сейфа не предлагают сохранить значение и не отдают его проверке правописания, автозамене и расширениям.
export const quiet = {
  autoComplete: 'off',
  autoCorrect: 'off',
  autoCapitalize: 'off',
  spellCheck: false,
  'data-1p-ignore': '',
  'data-bwignore': '',
  'data-lpignore': 'true',
  'data-form-type': 'other',
  'data-gramm': 'false',
} as const

type Props = { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; masked?: boolean } & Pick<InputHTMLAttributes<HTMLInputElement>, 'autoFocus' | 'disabled' | 'maxLength'>

// type="text" со скрытыми знаками (CSS), а не password: для password браузер предложил бы сохранить мастер-пароль у себя.
// Атрибута name нет намеренно: даже отправка формы без JavaScript не положила бы значение в адрес.
export function VaultInput({ label, value, onChange, error, hint, masked = true, ...rest }: Props) {
  const id = useId()
  const [show, setShow] = useState(false)
  const note = error || hint
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={masked ? 'pw-wrap' : undefined}>
        <input id={id} type="text" className={'input' + (masked && !show ? ' is-masked' : '') + (masked ? '' : ' mono')} value={value} aria-invalid={!!error} aria-describedby={note ? `${id}-note` : undefined} onChange={(e) => onChange(e.target.value)} {...quiet} {...rest} />
        {masked && (
          <button type="button" className="pw-eye" aria-label={show ? 'Скрыть пароль' : 'Показать пароль'} aria-pressed={show} onClick={() => setShow((s) => !s)}>
            <IconEye off={show} />
          </button>
        )}
      </div>
      {note && <p id={`${id}-note`} className={error ? 'field-error' : 'v-hint'} role={error ? 'alert' : undefined}>{note}</p>}
    </div>
  )
}
