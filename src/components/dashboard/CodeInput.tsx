'use client'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { motion } from 'motion/react'
import { EASE_OUT } from '@/components/shell/motion'

type Props = {
  onComplete: (code: string) => void
  describedBy: string
  invalid: boolean
  disabled: boolean
  // Родитель пересоздаёт компонент (key) после неудачной попытки: поля пустые, фокус в начало, встряска.
  shake: boolean
  autoFocus?: boolean
}

const EMPTY = Array<string>(6).fill('')

// Шесть полей кода (макет 10-login.html › TotpStep): вставка целиком, автопереход, Backspace назад.
export function CodeInput({ onComplete, describedBy, invalid, disabled, shake, autoFocus = true }: Props) {
  const [digits, setDigits] = useState(EMPTY)
  const refs = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    if (shake || autoFocus) refs.current[0]?.focus()
  }, [shake, autoFocus])

  const fill = (from: number, chars: string) => {
    const next = [...digits]
    let i = from
    for (const c of chars) {
      if (i > 5) break
      next[i++] = c
    }
    setDigits(next)
    if (next.every(Boolean)) onComplete(next.join(''))
    else refs.current[Math.min(i, 5)]?.focus()
  }

  const onKey = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      e.preventDefault()
      const next = [...digits]
      next[i - 1] = ''
      setDigits(next)
      refs.current[i - 1]?.focus()
    } else if (e.key === 'ArrowLeft' && i > 0) {
      e.preventDefault()
      refs.current[i - 1]?.focus()
    } else if (e.key === 'ArrowRight' && i < 5) {
      e.preventDefault()
      refs.current[i + 1]?.focus()
    }
  }

  return (
    <motion.fieldset
      className="code"
      data-invalid={invalid ? '' : undefined}
      aria-describedby={describedBy}
      animate={shake ? { x: [0, -8, 7, -5, 3, 0] } : undefined}
      transition={{ duration: 0.32, ease: EASE_OUT }}
    >
      <legend className="sr-only">Код подтверждения, 6 цифр</legend>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el }}
          className="digit"
          data-code-digit=""
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={i === 0 ? 6 : 1}
          value={d}
          aria-label={`Цифра ${i + 1} из 6`}
          aria-invalid={invalid}
          disabled={disabled}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '')
            if (!v) {
              const next = [...digits]
              next[i] = ''
              setDigits(next)
              return
            }
            fill(i, v.length > 1 && i === 0 ? v : v.slice(-1))
          }}
          onKeyDown={onKey(i)}
          onFocus={(e) => e.target.select()}
          onPaste={(e) => {
            e.preventDefault()
            const v = (e.clipboardData?.getData('text') || '').replace(/\D/g, '')
            if (v) fill(i, v)
          }}
        />
      ))}
    </motion.fieldset>
  )
}
