'use client'

import { useState } from 'react'
import { copySecret } from '@/lib/vault/browser'
import type { SecretField } from '@/lib/vault/crypto'
import { generatePassword, type SetName } from '@/lib/vault/password'
import { IconCopy, IconEye, IconMore } from '../icons'
import { TreeMenu } from '../TreeMenu'
import { quiet } from './inputs'

const SET_LABELS: Record<SetName, string> = { lower: 'a–z', upper: 'A–Z', digits: '0–9', symbols: '!#$' }

function Generator({ replaces, onUse, onClose }: { replaces: boolean; onUse: (p: string) => void; onClose: () => void }) {
  const [length, setLength] = useState(20)
  const [sets, setSets] = useState<Record<SetName, boolean>>({ lower: true, upper: true, digits: true, symbols: true })
  const [value, setValue] = useState(() => generatePassword(20, { lower: true, upper: true, digits: true, symbols: true }))
  const make = (n = length, s = sets) => setValue(generatePassword(n, s))
  return (
    <div className="v-gen" role="group" aria-label="Генератор паролей" data-generator="">
      <output className="v-gen-out" aria-label="Новый пароль">{value || 'Выберите хотя бы один набор'}</output>
      <label className="v-range">
        <span>Длина <b>{length}</b></span>
        <input type="range" min={8} max={64} value={length} autoComplete="off" onChange={(e) => { const n = Number(e.target.value); setLength(n); make(n) }} />
      </label>
      <div className="v-sets">
        {(Object.keys(SET_LABELS) as SetName[]).map((s) => (
          <label key={s}>
            <input type="checkbox" checked={sets[s]} autoComplete="off" onChange={(e) => { const next = { ...sets, [s]: e.target.checked }; setSets(next); make(length, next) }} />
            {SET_LABELS[s]}
          </label>
        ))}
      </div>
      <div className="v-row">
        <button type="button" className="btn btn-primary btn-sm" disabled={!value} onClick={() => onUse(value)}>{replaces ? 'Заменить значение' : 'Подставить'}</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => make()}>Другой</button>
        <button type="button" className="text-btn" onClick={onClose}>Закрыть</button>
      </div>
    </div>
  )
}

type Props = { field: SecretField; fresh: boolean; onChange: (patch: Partial<SecretField>) => void; onRemove: () => void }

// Скрытого значения в DOM нет: вместо него точки постоянной длины.
export function SecretFieldRow({ field, fresh, onChange, onRemove }: Props) {
  const [shown, setShown] = useState(fresh)
  const [panel, setPanel] = useState<'gen' | 'remove' | null>(null)
  const [note, setNote] = useState('')
  const { label, value, secret } = field
  const name = label.trim() || 'Поле'
  const hidden = secret && !shown && value !== ''
  const copy = () => copySecret(value).then(() => setNote('Скопировано. Через 30 секунд очистим буфер, если браузер разрешит.'), () => setNote('Браузер не дал скопировать.'))
  return (
    <li className="v-field" data-secret-field="">
      <div className="v-field-head">
        <input className="v-label" type="text" value={label} maxLength={100} placeholder="Название поля" aria-label="Название поля" autoFocus={fresh && !label} onChange={(e) => onChange({ label: e.target.value })} {...quiet} />
        {secret && (
          <button type="button" className="bar-btn" aria-label={`${hidden ? 'Показать' : 'Скрыть'} «${name}»`} disabled={!value} onClick={() => setShown(hidden)}>
            <IconEye off={!hidden} />
          </button>
        )}
        <button type="button" className="bar-btn" aria-label={`Скопировать «${name}»`} disabled={!value} onClick={copy}>
          <IconCopy />
        </button>
        <TreeMenu
          label={`Действия с полем «${name}»`}
          menuLabel="Действия с полем"
          className="bar-btn"
          items={[
            { label: 'Придумать пароль', onSelect: () => setPanel('gen') },
            { label: secret ? 'Не скрывать значение' : 'Скрывать значение', onSelect: () => { setShown(false); onChange({ secret: !secret }) } },
            { label: 'Удалить поле', onSelect: () => setPanel('remove') },
          ]}
        >
          <IconMore />
        </TreeMenu>
      </div>
      {hidden ? (
        <button type="button" className="v-value v-mask" aria-label={`«${name}» скрыто, показать`} onClick={() => setShown(true)}>••••••••••••</button>
      ) : (
        <textarea className="v-value" rows={1} value={value} maxLength={20_000} placeholder="Значение" aria-label={`Значение «${name}»`} autoFocus={fresh && !!label} onFocus={() => setShown(true)} onChange={(e) => onChange({ value: e.target.value })} {...quiet} />
      )}
      {note && <p className="v-hint" role="status">{note}</p>}
      {panel === 'gen' && <Generator replaces={value !== ''} onUse={(p) => { onChange({ value: p, secret: true }); setShown(true); setPanel(null) }} onClose={() => setPanel(null)} />}
      {panel === 'remove' && (
        <div className="v-row" role="alert">
          <span>Удалить поле вместе со значением? Вернуть не получится.</span>
          <button type="button" className="btn btn-danger btn-sm" onClick={onRemove}>Удалить</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPanel(null)}>Оставить</button>
        </div>
      )}
    </li>
  )
}
