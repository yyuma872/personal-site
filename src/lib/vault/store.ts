import type { SortableNode } from '../kb'
import { newVault, openVault, rewrapVault, seal, unseal, type FreshVault, type SecretData, type Sealed, type WrapKind, type Wraps } from './crypto'

// Состояние сейфа в памяти вкладки: ключ, названия, несохранённое. Ни storage, ни URL, ни лога здесь нет и быть не должно.
export const IDLE_MS = 5 * 60_000
const MAX_CIPHERTEXT_B64 = Math.ceil((128 * 1024 + 16) / 3) * 4 // предел сервера (src/server/vault.ts)

export type VaultNode = SortableNode & { icon: string | null }
type Item = { id: string; version: number } & Sealed
export type VaultApi = {
  getVault(): Promise<({ version: number } & Wraps) | null>
  createVault(w: Wraps): Promise<{ version: number } | { exists: true }>
  replaceVault(w: { version: number } & Wraps): Promise<{ version: number } | { conflict: true }>
  listSecrets(): Promise<Item[]>
  getSecret(id: string): Promise<Item | null>
  createSecret(i: { id: string; parentId: string | null } & Sealed): Promise<VaultNode>
  saveSecret(i: Item): Promise<{ version: number; updatedAt: Date } | { conflict: true }>
}

export type StoreErrorCode = 'exists' | 'changed' | 'absent' | 'missing' | 'locked'
export class StoreError extends Error {
  code: StoreErrorCode
  constructor(code: StoreErrorCode) {
    super(`vault: ${code}`)
    this.code = code
  }
}

export type SaveInfo = { kind: 'dirty' | 'error' | 'conflict' | 'too_big' } | { kind: 'saved'; at: Date }
export type VaultSnapshot = {
  status: 'idle' | 'loading' | 'failed' | 'absent' | 'locked' | 'open'
  /** Настоящие названия, только пока сейф открыт. */
  titles: ReadonlyMap<string, string>
  saves: ReadonlyMap<string, SaveInfo>
}
const EMPTY: VaultSnapshot = { status: 'idle', titles: new Map(), saves: new Map() }

// draft: открытый текст, есть только при открытом сейфе. sealed: шифротекст, который отправляется (или ждёт повтора).
// next: зашифрованное при блокировке, уходит после sealed.
type Entry = { version: number; draft: SecretData | null; dirty: boolean; sealed: Sealed | null; next: Promise<Sealed> | null; running: boolean; save: SaveInfo | null; timer?: ReturnType<typeof setTimeout> }

const tooBig = (s: Sealed | null) => !!s && s.ciphertext.length > MAX_CIPHERTEXT_B64
const unsent = (e: Entry) => e.dirty || !!e.sealed || !!e.next || e.running

const FIRST: SecretData = {
  title: '',
  fields: [
    { id: 'login', label: 'Логин', value: '', secret: false },
    { id: 'password', label: 'Пароль', value: '', secret: true },
  ],
  notes: '',
}

export function createVaultStore(api: VaultApi, { now = Date.now, saveDelay = 800, retryDelay = 5000 } = {}) {
  let status: VaultSnapshot['status'] = 'idle'
  let key: CryptoKey | null = null
  let titles = new Map<string, string>()
  let epoch = 0 // растёт при блокировке: начатое до неё не открывает сейф и не возвращает расшифрованное
  let lastActive = 0
  let snapshot = EMPTY
  const entries = new Map<string, Entry>()
  const listeners = new Set<() => void>()

  function emit(next = status) {
    status = next
    const saves = new Map<string, SaveInfo>()
    for (const [id, e] of entries) if (e.save) saves.set(id, e.save)
    snapshot = { status, titles: new Map(titles), saves }
    listeners.forEach((l) => l())
  }

  async function load() {
    if (key) return
    if (status !== 'locked') emit('loading')
    try {
      const meta = await api.getVault()
      if (!key) emit(meta ? 'locked' : 'absent')
    } catch {
      if (!key) emit('failed')
    }
  }

  async function currentVault() {
    const meta = await api.getVault()
    if (!meta) throw new StoreError('absent')
    return meta
  }

  async function activate(k: CryptoKey, at: number) {
    const items = await api.listSecrets()
    const found = new Map<string, string>()
    // Не расшифровалась (повреждена или подменена): остаётся «Защищённая запись», причину покажет сама страница.
    await Promise.all(items.map((i) => unseal(k, i.id, i).then((d) => found.set(i.id, d.title), () => {})))
    if (epoch !== at) return
    key = k
    titles = found
    lastActive = now()
    emit('open')
  }

  async function unlock(password: string) {
    const at = epoch
    await activate(await openVault(await currentVault(), 'password', password), at)
  }

  // Код показывается до записи на сервер: пока владелец не подтвердил, что сохранил его, ничего не меняется.
  const pendingVault = (fresh: FreshVault, write: () => Promise<void>) => ({
    code: fresh.code,
    commit: async () => {
      const at = epoch
      await write()
      await activate(fresh.key, at)
    },
  })

  async function prepare(password: string) {
    const fresh = await newVault(password)
    return pendingVault(fresh, async () => {
      if ('exists' in (await api.createVault(fresh.wraps))) throw new StoreError('exists')
    })
  }

  async function prepareChange(by: WrapKind, secret: string, password: string) {
    const meta = await currentVault()
    const fresh = await rewrapVault(meta, by, secret, password)
    return pendingVault(fresh, async () => {
      if ('conflict' in (await api.replaceVault({ version: meta.version, ...fresh.wraps }))) throw new StoreError('changed')
    })
  }

  // Прячет открытый текст записи: несохранённое сразу шифруется и досылается уже без ключа.
  function park(id: string, e: Entry, k: CryptoKey) {
    clearTimeout(e.timer)
    if (e.dirty && e.draft) {
      e.next = seal(k, id, e.draft)
      if (tooBig(e.sealed)) e.sealed = null
    }
    e.dirty = false
    e.draft = null
    if (unsent(e)) void flush(id)
    else entries.delete(id)
  }

  function lock() {
    epoch++
    const k = key
    if (!k) return
    key = null
    titles = new Map()
    for (const [id, e] of entries) park(id, e, k)
    emit('locked')
  }

  async function create(parentId: string | null): Promise<VaultNode> {
    if (!key) throw new StoreError('locked')
    const id = crypto.randomUUID()
    const at = epoch
    const node = await api.createSecret({ id, parentId, ...(await seal(key, id, FIRST)) })
    if (epoch === at) {
      titles.set(id, FIRST.title)
      emit()
    }
    return node
  }

  async function open(id: string): Promise<SecretData> {
    const [k, at] = [key, epoch]
    if (!k) throw new StoreError('locked')
    let e = entries.get(id)
    if (e?.draft) return e.draft
    let from = e && ((await e.next) ?? e.sealed)
    if (!from) {
      const item = await api.getSecret(id)
      if (!item) throw new StoreError('missing')
      e = { version: item.version, draft: null, dirty: false, sealed: null, next: null, running: false, save: null }
      from = item
    }
    const data = await unseal(k, id, from)
    if (epoch !== at) throw new StoreError('locked')
    e!.draft = data
    entries.set(id, e!)
    titles.set(id, data.title)
    emit()
    return data
  }

  function edit(id: string, data: SecretData) {
    if (!key) return
    let e = entries.get(id)
    // Только что созданная запись: на сервере версия 1.
    if (!e) entries.set(id, (e = { version: 1, draft: null, dirty: false, sealed: null, next: null, running: false, save: null }))
    e.draft = data
    e.dirty = true
    titles.set(id, data.title)
    if (tooBig(e.sealed)) e.sealed = null
    if (e.save?.kind !== 'conflict') e.save = { kind: 'dirty' }
    clearTimeout(e.timer)
    e.timer = setTimeout(() => void flush(id), saveDelay)
    emit()
  }

  // Один запрос за раз. Не дошедший шифротекст повторяется тем же, а не заново зашифрованным: сервер узнаёт повтор по IV.
  async function flush(id: string): Promise<void> {
    const e = entries.get(id)
    if (!e || e.running) return
    clearTimeout(e.timer)
    e.running = true
    const alive = () => entries.get(id) === e
    try {
      while (alive() && e.save?.kind !== 'conflict') {
        if (!e.sealed) {
          if (e.next) {
            const next = e.next
            e.sealed = await next
            if (e.next === next) e.next = null
          } else if (e.dirty && e.draft && key) {
            e.dirty = false
            // Через next, а не напрямую: open должен видеть и то, что ещё шифруется.
            e.next = seal(key, id, e.draft)
          } else break
          continue
        }
        if (tooBig(e.sealed)) {
          if (e.dirty || e.next) {
            e.sealed = null
            continue
          }
          e.save = { kind: 'too_big' }
          break
        }
        try {
          const res = await api.saveSecret({ id, version: e.version, iv: e.sealed.iv, ciphertext: e.sealed.ciphertext })
          if ('conflict' in res) {
            e.save = { kind: 'conflict' }
            break
          }
          e.version = res.version
          e.sealed = null
          e.save = e.dirty || e.next ? { kind: 'dirty' } : { kind: 'saved', at: new Date(res.updatedAt) }
        } catch {
          e.save = { kind: 'error' }
          e.timer = setTimeout(() => void flush(id), retryDelay)
          break
        }
      }
    } finally {
      e.running = false
      if (alive()) {
        if (!unsent(e) && !e.draft) entries.delete(id)
        emit()
      }
    }
  }

  /** Уход со страницы записи: досылает правку и убирает открытый текст из памяти. */
  function close(id: string) {
    const e = entries.get(id)
    if (!e || !key) return
    park(id, e, key)
    emit()
  }

  function drop(id: string) {
    clearTimeout(entries.get(id)?.timer)
    entries.delete(id)
  }

  function checkIdle() {
    if (key && now() - lastActive >= IDLE_MS) lock()
  }

  return {
    subscribe: (l: () => void) => (listeners.add(l), () => void listeners.delete(l)),
    getSnapshot: () => snapshot,
    getServerSnapshot: () => EMPTY,
    load,
    unlock,
    prepare,
    prepareChange,
    lock,
    create,
    open,
    edit,
    close,
    /** Отказ от своей версии при конфликте: следующий open прочитает серверную. */
    discard(id: string) {
      drop(id)
      emit()
    },
    /** Страницы удалены: досылать нечего. */
    forget(ids: string[]) {
      for (const id of ids) {
        drop(id)
        titles.delete(id)
      }
      emit()
    },
    flushAll: () => [...entries.keys()].forEach((id) => void flush(id)),
    pending: () => [...entries.values()].some(unsent),
    checkIdle,
    touch() {
      checkIdle()
      lastActive = now()
    },
  }
}
export type VaultStore = ReturnType<typeof createVaultStore>
