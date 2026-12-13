'use client'

import { useTranslations } from 'next-intl'
import { MSG_KEY, type TypeFilter } from './types'

type Props = { filters: TypeFilter[]; value: TypeFilter; count: number; onChange: (v: TypeFilter) => void }

// Фильтр по типу работы: сегменты и счётчик. Хэши #web, #bot, #app ставят значение снаружи.
export function WorkFilter({ filters, value, count, onChange }: Props) {
  const t = useTranslations('portfolio')
  return (
    <div className="filter">
      <div className="seg" role="group" aria-label={t('filterLabel')} data-filter="">
        {filters.map((k) => (
          <button key={k} type="button" data-type={k} aria-pressed={value === k} onClick={() => onChange(k)}>
            {t(k === 'all' ? 'all' : MSG_KEY[k])}
          </button>
        ))}
      </div>
      <span className="label count" aria-live="polite" data-count="">
        {t('shown', { n: count })}
      </span>
    </div>
  )
}
