'use client'

import { useEffect, useState } from 'react'
import type { SecretData, SecretField } from '@/lib/vault/crypto'
import { DeleteDialog } from '../DeleteDialog'
import { IconLock, IconPlus, IconTrash } from '../icons'
import { DEFAULT_TITLE, useKb } from '../kb-context'
import { clock } from '../useAutosave'
import { quiet } from './inputs'
import { SecretFieldRow } from './SecretFieldRow'
import { useVault, vault } from './useVault'
import { ChangePasswordDialog } from './VaultDialogs'
import { VaultGate } from './VaultForms'

const PRESETS: { name: string; label: string; secret: boolean }[] = [
  { name: 'Логин', label: 'Логин', secret: false },
  { name: 'Пароль', label: 'Пароль', secret: true },
  { name: 'Ключ API', label: 'Ключ API', secret: true },
  { name: 'Ссылка', label: 'Ссылка', secret: false },
  { name: 'Другое', label: '', secret: true },
]

export function SecretView({ id }: { id: string }) {
  const { status, saves } = useVault()
  const [round, setRound] = useState(0)
  if (status === 'open') return <SecretEditor key={round} id={id} onReload={() => { vault.discard(id); setRound((r) => r + 1) }} />
  return (
    <section className="kb-page v-locked" data-secret-locked="">
      <IconLock size={36} />
      <h1>Запись <em className="hl">закрыта</em></h1>
      {saves.has(id) && <p className="v-warn" role="status">Последняя правка зашифрована, но ещё не на сервере. Не закрывайте вкладку: отправим, как только получится.</p>}
      <VaultGate canSetup={false} />
    </section>
  )
}

// Существует только при открытом сейфе: блокировка размонтирует его вместе со всем расшифрованным.
function SecretEditor({ id, onReload }: { id: string; onReload: () => void }) {
  const { saves } = useVault()
  const { setStatus, patchNode } = useKb()
  const [data, setData] = useState<SecretData | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'delete' | 'password' | null>(null)
  const save = saves.get(id)

  useEffect(() => {
    let live = true
    vault.open(id).then(
      (d) => live && setData(d),
      (e: { code?: string }) => live && setFailed(e.code ?? 'network'),
    )
    return () => {
      live = false
      vault.close(id)
    }
  }, [id])

  useEffect(() => {
    if (!save) return setStatus({ kind: 'idle' })
    if (save.kind === 'saved') {
      setStatus({ kind: 'saved', at: clock(save.at) })
      patchNode(id, { updatedAt: save.at })
    } else setStatus({ kind: save.kind === 'too_big' ? 'conflict' : save.kind })
  }, [id, save, setStatus, patchNode])
  useEffect(() => () => setStatus({ kind: 'idle' }), [setStatus])

  const update = (patch: Partial<SecretData>) => {
    if (!data) return
    const next = { ...data, ...patch }
    setData(next)
    vault.edit(id, next)
  }
  const setField = (fid: string, patch: Partial<SecretField>) => update({ fields: data!.fields.map((f) => (f.id === fid ? { ...f, ...patch } : f)) })
  const add = (label: string, secret: boolean) => {
    const fid = crypto.randomUUID()
    setFresh(fid)
    update({ fields: [...data!.fields, { id: fid, label, value: '', secret }] })
  }

  if (failed)
    return (
      <div className="kb-page v-locked" data-secret-failed={failed}>
        <h1>Запись <em className="hl">не открылась</em></h1>
        <p>
          {failed === 'corrupt'
            ? 'Шифр повреждён или подменён: проверка подлинности не прошла. Содержимое может быть в резервной копии базы.'
            : failed === 'missing' ? 'Содержимого этой записи на сервере нет.' : 'Не получилось связаться с сервером.'}
        </p>
        <button type="button" className="btn btn-secondary" onClick={onReload}>Ещё раз</button>
      </div>
    )
  if (!data) return <div className="kb-page v-wait" aria-busy="true" />

  return (
    <div className="kb-page v-page" data-secret="">
      {save?.kind === 'conflict' && (
        <div className="kb-banner" role="alert" data-conflict="">
          <span>Запись изменена в другой вкладке. Ваша правка не сохранена: скопируйте нужное и загрузите свежую версию.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onReload}>Загрузить свежую</button>
        </div>
      )}
      {save?.kind === 'too_big' && <div className="kb-banner" role="alert"><span>Запись больше 128 КБ и не сохраняется. Сократите заметки или поля.</span></div>}
      <header className="v-head">
        <textarea className="kb-title" rows={1} value={data.title} maxLength={200} placeholder={DEFAULT_TITLE} aria-label="Название записи" autoFocus={!data.title} onChange={(e) => update({ title: e.target.value.replace(/\n/g, ' ') })} {...quiet} />
        <div className="kb-meta">
          <span className="v-badge"><IconLock size={14} />Зашифровано</span>
          <button type="button" className="kb-del v-plain" onClick={() => setDialog('password')}>Сменить пароль</button>
          <button type="button" className="kb-del" data-page-delete="" onClick={() => setDialog('delete')}><IconTrash size={15} />Удалить</button>
        </div>
      </header>
      <ul className="v-fields" aria-label="Поля">
        {data.fields.map((f) => (
          <SecretFieldRow key={f.id} field={f} fresh={f.id === fresh} onChange={(p) => setField(f.id, p)} onRemove={() => update({ fields: data.fields.filter((x) => x.id !== f.id) })} />
        ))}
      </ul>
      <div className="v-add" role="group" aria-label="Добавить поле">
        {PRESETS.map((p) => (
          <button key={p.name} type="button" className="tag-add" disabled={data.fields.length >= 50} onClick={() => add(p.label, p.secret)}><IconPlus size={13} />{p.name}</button>
        ))}
      </div>
      <label className="v-notes">
        <span className="f-label">Заметки</span>
        <textarea className="input" rows={4} value={data.notes} maxLength={40_000} onChange={(e) => update({ notes: e.target.value })} {...quiet} />
      </label>
      {dialog === 'password' && <ChangePasswordDialog onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <DeleteDialog id={id} title={data.title || DEFAULT_TITLE} text="Все поля и заметки пропадут." onClose={() => setDialog(null)} />}
    </div>
  )
}
