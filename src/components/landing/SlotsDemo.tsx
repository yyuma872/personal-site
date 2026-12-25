'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

const SLOTS = ['9:00', '9:30', '10:00', '11:30', '12:00', '14:00', '15:30', '16:00', '17:30']

// Живой блок «запись на приём»: часть времени занята, выбор подтверждается подписью.
export function SlotsDemo() {
  const t = useTranslations('home.works.slots')
  const [time, setTime] = useState<string | null>(null)
  return (
    <>
      <div className="pad">
        <h3>{t('title')}</h3>
        <div className="slots" role="group" aria-label={t('label')}>
          {SLOTS.map((slot, i) => (
            <button key={slot} type="button" aria-pressed={time === slot} disabled={i % 4 === 1} onClick={() => setTime(slot)}>
              {slot}
            </button>
          ))}
        </div>
      </div>
      <div className="cap">
        <p data-slot-status="" aria-live="polite">
          {time ? t('done', { time }) : t('hint')}
        </p>
      </div>
    </>
  )
}
