import { useEffect, useSyncExternalStore } from 'react'
import { createSecret, createVault, getSecret, getVault, listSecrets, replaceVault, saveSecret } from '@/server/vault'
import { watchVault } from '@/lib/vault/browser'
import { createVaultStore } from '@/lib/vault/store'

// Один сейф на вкладку. На сервере этот модуль ничего не хранит: всё наполнение начинается с действий в браузере.
export const vault = createVaultStore({ getVault, createVault, replaceVault, listSecrets, getSecret, createSecret, saveSecret })

export const useVault = () => useSyncExternalStore(vault.subscribe, vault.getSnapshot, vault.getServerSnapshot)

/** Следит за бездействием, пока открыт раздел. Уход из раздела закрывает сейф. */
export function useVaultWatch() {
  useEffect(() => watchVault(vault), [])
}
