'use client'

import { SORT_LABELS, SORT_MODES, type SortMode } from '@/lib/kb'
import { useKb } from './kb-context'

export function SortSelect() {
  const { sort, setSort } = useKb()
  return (
    <label className="kb-sort">
      <span>Порядок</span>
      <select value={sort} data-kb-sort="" onChange={(e) => setSort(e.target.value as SortMode)}>
        {SORT_MODES.map((m) => (
          <option key={m} value={m}>{SORT_LABELS[m]}</option>
        ))}
      </select>
    </label>
  )
}
