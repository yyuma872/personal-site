'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useKb } from '../kb-context'
import { ChangeForm, VaultGate } from './VaultForms'
import { useVault, vault } from './useVault'

function VaultDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog ref={ref} className="kb-confirm v-dialog" aria-labelledby="v-dialog-title" translate="no" onClose={onClose} data-vault-dialog="">
      <div className="v-dialog-head">
        <h2 id="v-dialog-title">{title}</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => ref.current?.close()}>Отмена</button>
      </div>
      {children}
    </dialog>
  )
}

// «Защищённая запись» в меню создания: сейф создать или открыть, затем сразу новая запись.
export function NewSecretDialog({ parentId, onClose }: { parentId: string | null; onClose: () => void }) {
  const { status } = useVault()
  const { addNode } = useKb()
  const router = useRouter()
  const [failed, setFailed] = useState(false)
  const started = useRef(false)
  const make = useCallback(() => {
    if (started.current) return
    started.current = true
    vault.create(parentId).then(
      (node) => {
        addNode(node)
        router.push(`/dashboard/knowledge/${node.id}`)
        onClose()
      },
      () => {
        started.current = false
        setFailed(true)
      },
    )
  }, [parentId, addNode, router, onClose])
  useEffect(() => {
    if (status === 'open') make()
  }, [status, make])
  if (status === 'open' && !failed) return null
  return (
    <VaultDialog title={status === 'absent' ? 'Новый сейф' : 'Защищённая запись'} onClose={onClose}>
      {status === 'open' ? (
        <div className="v-form">
          <p className="field-error" role="alert">Не получилось создать запись.</p>
          <button type="button" className="btn btn-primary" onClick={() => { setFailed(false); make() }}>Ещё раз</button>
        </div>
      ) : (
        <VaultGate canSetup />
      )}
    </VaultDialog>
  )
}

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  return (
    <VaultDialog title="Сменить мастер-пароль" onClose={onClose}>
      <p className="v-lead">Записи останутся на месте. Вместе с паролем сменится и код восстановления.</p>
      <ChangeForm by="password" onDone={onClose} />
    </VaultDialog>
  )
}
