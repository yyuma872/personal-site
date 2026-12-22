import type { VaultStore } from './store'

// Связь сейфа с браузером: бездействие, закрытие вкладки, другие вкладки, буфер обмена.
const CHANNEL = 'kb-vault'
const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
export const CLIPBOARD_MS = 30_000

/** Закрыть сейф во всех вкладках. Сообщение без данных. */
export function announceLock() {
  if (typeof BroadcastChannel === 'undefined') return
  const c = new BroadcastChannel(CHANNEL)
  c.postMessage('lock')
  c.close()
}

let asksBeforeUnload = false

/** Возвращает отключение; оно же закрывает сейф. */
export function watchVault(store: VaultStore): () => void {
  if (!asksBeforeUnload) {
    // Не снимается: недосланный шифротекст может ждать сети и после ухода из раздела.
    asksBeforeUnload = true
    window.addEventListener('beforeunload', (e) => {
      if (store.pending()) e.preventDefault()
    })
  }
  const off = new AbortController()
  const { signal } = off
  for (const type of ACTIVITY) window.addEventListener(type, store.touch, { signal, passive: true, capture: true })
  // Таймеры в фоне и во сне замирают, поэтому срок сверяется по часам и сразу при возвращении.
  const timer = setInterval(store.checkIdle, 5000)
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? store.flushAll() : store.checkIdle()), { signal })
  // Иначе страница с расшифрованным могла бы остаться в кэше «назад-вперёд».
  window.addEventListener('pagehide', store.lock, { signal })
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)
  if (channel) channel.onmessage = store.lock
  return () => {
    off.abort()
    clearInterval(timer)
    channel?.close()
    store.lock()
  }
}

const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).join()

let stopPrevious = () => {}

// Через 30 с буфер очищается, если в нём всё ещё скопированное. Для сравнения хранится хэш, а не само значение.
// Читать буфер запрещено: чистим вслепую, только если из вкладки не уходили (иначе там уже может быть чужое).
export async function copySecret(text: string): Promise<void> {
  await navigator.clipboard.writeText(text)
  const own = await digest(text)
  stopPrevious()
  let left = false
  const off = new AbortController()
  window.addEventListener('blur', () => (left = true), { signal: off.signal })
  const clear = async () => {
    if (!document.hasFocus()) return window.addEventListener('focus', () => void clear(), { once: true, signal: off.signal })
    off.abort()
    try {
      const now = await navigator.clipboard.readText().catch(() => null)
      if (now === null ? !left : (await digest(now)) === own) await navigator.clipboard.writeText('')
    } catch {
      // Браузер не разрешил писать в буфер без нажатия: сделать больше нечего.
    }
  }
  const timer = setTimeout(() => void clear(), CLIPBOARD_MS)
  stopPrevious = () => {
    clearTimeout(timer)
    off.abort()
  }
}
