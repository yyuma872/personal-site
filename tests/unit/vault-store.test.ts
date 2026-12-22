import { beforeEach, describe, expect, it, vi } from 'vitest'
import { unseal, openVault, type SecretData, type Sealed, type Wraps } from '@/lib/vault/crypto'
import { createVaultStore, IDLE_MS, type VaultApi, type VaultNode } from '@/lib/vault/store'

const PASSWORD = 'мастер-пароль сейфа 7'
const CANARY = 'CANARY-секрет'
const secret = (value: string): SecretData => ({ title: `Банк ${CANARY}`, fields: [{ id: 'f', label: 'Пароль', value, secret: true }], notes: '' })

// Сервер в памяти с теми же правилами версий, что src/server/vault.ts. Всё, что до него дошло, пишется в log.
function fakeServer() {
  const s = { meta: null as null | ({ version: number } & Wraps), items: new Map<string, { version: number } & Sealed>(), log: [] as string[], down: false }
  const call = <T>(name: string, input: unknown, f: () => T): Promise<T> => {
    s.log.push(name + JSON.stringify(input ?? null))
    return s.down ? Promise.reject(new Error('нет сети')) : Promise.resolve(f())
  }
  const api: VaultApi = {
    getVault: () => call('getVault', null, () => s.meta),
    createVault: (w) => call('createVault', w, () => (s.meta ? { exists: true as const } : ((s.meta = { version: 1, ...w }), { version: 1 }))),
    replaceVault: ({ version, ...w }) => call('replaceVault', w, () => (s.meta?.version !== version ? { conflict: true as const } : ((s.meta = { version: version + 1, ...w }), { version: version + 1 }))),
    listSecrets: () => call('listSecrets', null, () => [...s.items].map(([id, i]) => ({ id, ...i }))),
    getSecret: (id) => call('getSecret', id, () => (s.items.has(id) ? { id, ...s.items.get(id)! } : null)),
    createSecret: (i) => call('createSecret', i, () => {
      s.items.set(i.id, { version: 1, iv: i.iv, ciphertext: i.ciphertext })
      return { id: i.id } as VaultNode
    }),
    saveSecret: (i) => call('saveSecret', i, () => {
      const cur = s.items.get(i.id)
      if (cur?.version !== i.version) return { conflict: true as const }
      s.items.set(i.id, { version: i.version + 1, iv: i.iv, ciphertext: i.ciphertext })
      return { version: i.version + 1, updatedAt: new Date() }
    }),
  }
  return { s, api }
}

let srv: ReturnType<typeof fakeServer>
let now: number
let store: ReturnType<typeof createVaultStore>
const make = () => createVaultStore(srv.api, { now: () => now, saveDelay: 5, retryDelay: 20 })
const stored = async (id: string) => unseal(await openVault(srv.s.meta!, 'password', PASSWORD), id, srv.s.items.get(id)!)
const setup = async () => {
  const { commit } = await store.prepare(PASSWORD)
  await commit()
  return (await store.create(null)).id
}

beforeEach(() => {
  srv = fakeServer()
  now = 1_000_000
  store = make()
})

describe('создание и вход', () => {
  it('до подтверждения кода на сервер ничего не уходит', async () => {
    await store.load()
    expect(store.getSnapshot().status).toBe('absent')
    const { code, commit } = await store.prepare(PASSWORD)
    expect(code).toMatch(/^[A-Z2-7-]{39}$/)
    expect(srv.s.log.filter((l) => l.startsWith('createVault'))).toHaveLength(0)
    await commit()
    expect(store.getSnapshot().status).toBe('open')
  })

  it('сейф уже создан в другой вкладке: exists, чужой не тронут', async () => {
    const { commit } = await store.prepare(PASSWORD)
    await setup()
    const before = srv.s.meta
    await expect(make().prepare(PASSWORD).then((p) => p.commit())).rejects.toMatchObject({ code: 'exists' })
    await expect(commit()).rejects.toMatchObject({ code: 'exists' })
    expect(srv.s.meta).toBe(before)
  })

  it('неверный пароль не открывает, верный показывает названия', async () => {
    const id = await setup()
    store.edit(id, secret('1'))
    await vi.waitFor(() => expect(store.pending()).toBe(false))
    store.lock()
    await expect(store.unlock('совсем не тот пароль')).rejects.toMatchObject({ code: 'wrong' })
    expect(store.getSnapshot()).toMatchObject({ status: 'locked' })
    await store.unlock(PASSWORD)
    expect(store.getSnapshot().titles.get(id)).toBe(`Банк ${CANARY}`)
  })

  it('блокировка во время входа сильнее входа', async () => {
    await setup()
    store.lock()
    const entering = store.unlock(PASSWORD)
    store.lock()
    await entering
    expect(store.getSnapshot().status).toBe('locked')
    expect(store.getSnapshot().titles.size).toBe(0)
  })

  it('подменённая запись не мешает открыть остальные, сама не открывается', async () => {
    const a = await setup()
    const b = (await store.create(null)).id
    srv.s.items.set(b, srv.s.items.get(a)!)
    store.lock()
    await store.unlock(PASSWORD)
    expect(store.getSnapshot().titles.has(a)).toBe(true)
    expect(store.getSnapshot().titles.has(b)).toBe(false)
    await expect(store.open(b)).rejects.toMatchObject({ code: 'corrupt' })
  })

  it('смена пароля кодом восстановления: записи на месте, старый пароль не подходит, до подтверждения действует старый', async () => {
    const { code, commit } = await store.prepare(PASSWORD)
    await commit()
    const id = (await store.create(null)).id
    store.edit(id, secret('1'))
    await vi.waitFor(() => expect(store.pending()).toBe(false))
    store.lock()
    const change = await store.prepareChange('recovery', code, 'другой мастер-пароль 8')
    await store.unlock(PASSWORD)
    store.lock()
    await change.commit()
    expect((await store.open(id)).fields[0].value).toBe('1')
    store.lock()
    await expect(store.unlock(PASSWORD)).rejects.toMatchObject({ code: 'wrong' })
    await store.unlock('другой мастер-пароль 8')
    await expect(store.prepareChange('recovery', code, 'третий мастер-пароль 9')).rejects.toMatchObject({ code: 'wrong' })
  })

  it('пароль сменили в другой вкладке между подготовкой и подтверждением: changed', async () => {
    await setup()
    const a = await store.prepareChange('password', PASSWORD, 'другой мастер-пароль 8')
    const b = await store.prepareChange('password', PASSWORD, 'третий мастер-пароль 9')
    await a.commit()
    await expect(b.commit()).rejects.toMatchObject({ code: 'changed' })
  })
})

describe('сохранение и блокировка', () => {
  it('правка уходит шифротекстом, открытого текста и пароля в запросах нет', async () => {
    const id = await setup()
    store.edit(id, secret('v1'))
    expect(store.getSnapshot().saves.get(id)?.kind).toBe('dirty')
    await vi.waitFor(() => expect(store.getSnapshot().saves.get(id)?.kind).toBe('saved'))
    expect((await stored(id)).fields[0].value).toBe('v1')
    const sent = srv.s.log.join('\n')
    for (const s of [CANARY, PASSWORD, 'Банк', '"title"']) expect(sent).not.toContain(s)
  })

  it('блокировка сразу убирает названия, а несохранённое доезжает', async () => {
    const id = await setup()
    store.edit(id, secret('последняя правка'))
    store.lock()
    expect(store.getSnapshot().status).toBe('locked')
    expect(store.getSnapshot().titles.size).toBe(0)
    await expect(store.open(id)).rejects.toMatchObject({ code: 'locked' })
    await vi.waitFor(() => expect(store.pending()).toBe(false))
    expect((await stored(id)).fields[0].value).toBe('последняя правка')
  })

  it('без сети при блокировке: шифротекст ждёт в памяти, после входа правка видна, потом сохраняется', async () => {
    const id = await setup()
    srv.s.down = true
    store.edit(id, secret('первая'))
    await vi.waitFor(() => expect(store.getSnapshot().saves.get(id)?.kind).toBe('error'))
    store.edit(id, secret('вторая'))
    store.lock()
    expect(store.pending()).toBe(true)
    // Сеть есть для входа, но сохранение ещё не повторялось.
    srv.s.down = false
    const save = srv.api.saveSecret
    srv.api.saveSecret = () => Promise.reject(new Error('нет сети'))
    await store.unlock(PASSWORD)
    expect((await store.open(id)).fields[0].value).toBe('вторая')
    srv.api.saveSecret = save
    await vi.waitFor(() => expect(store.pending()).toBe(false))
    expect((await stored(id)).fields[0].value).toBe('вторая')
  })

  it('правка во время отправки уходит следом с новой версией', async () => {
    const id = await setup()
    const save = srv.api.saveSecret
    let release: (() => void) | undefined
    srv.api.saveSecret = async (i) => {
      await new Promise<void>((r) => (release = r))
      return save(i)
    }
    store.edit(id, secret('a'))
    await vi.waitFor(() => expect(release).toBeDefined())
    srv.api.saveSecret = save
    store.edit(id, secret('b'))
    release!()
    await vi.waitFor(() => expect(store.pending()).toBe(false))
    expect(srv.s.items.get(id)!.version).toBe(3)
    expect((await stored(id)).fields[0].value).toBe('b')
  })

  it('ушли со страницы и сразу вернулись, пока правка шифруется: видна правка, а не старое', async () => {
    const id = await setup()
    store.edit(id, secret('свежая'))
    store.flushAll()
    store.close(id)
    expect((await store.open(id)).fields[0].value).toBe('свежая')
    await vi.waitFor(() => expect(store.pending()).toBe(false))
    expect((await stored(id)).fields[0].value).toBe('свежая')
  })

  it('повторное открытие без ухода отдаёт набранное', async () => {
    const id = await setup()
    store.edit(id, secret('набрано'))
    expect((await store.open(id)).fields[0].value).toBe('набрано')
    await vi.waitFor(() => expect(store.pending()).toBe(false))
  })

  it('конфликт: чужая версия не затёрта, своя не потеряна; «свежая версия» читает с сервера', async () => {
    const id = await setup()
    await store.open(id)
    const other = make()
    await other.unlock(PASSWORD)
    await other.open(id)
    other.edit(id, secret('чужая'))
    await vi.waitFor(() => expect(other.pending()).toBe(false))
    store.edit(id, secret('моя'))
    await vi.waitFor(() => expect(store.getSnapshot().saves.get(id)?.kind).toBe('conflict'))
    expect((await stored(id)).fields[0].value).toBe('чужая')
    store.lock()
    await store.unlock(PASSWORD)
    expect((await store.open(id)).fields[0].value).toBe('моя')
    store.discard(id)
    expect((await store.open(id)).fields[0].value).toBe('чужая')
    expect(store.pending()).toBe(false)
  })

  it('слишком большая запись не отправляется, после сокращения сохраняется', async () => {
    const id = await setup()
    store.edit(id, { ...secret('x'), notes: 'я'.repeat(70_000) })
    await vi.waitFor(() => expect(store.getSnapshot().saves.get(id)?.kind).toBe('too_big'))
    expect(srv.s.items.get(id)!.version).toBe(1)
    store.edit(id, secret('короче'))
    await vi.waitFor(() => expect(store.pending()).toBe(false))
    expect((await stored(id)).fields[0].value).toBe('короче')
  })

  it('удалённая страница ничего не досылает', async () => {
    const id = await setup()
    store.edit(id, secret('x'))
    store.forget([id])
    await new Promise((r) => setTimeout(r, 30))
    expect(srv.s.items.get(id)!.version).toBe(1)
    expect(store.pending()).toBe(false)
    expect(store.getSnapshot().titles.has(id)).toBe(false)
  })
})

describe('бездействие', () => {
  it('через 5 минут закрывается; действие продлевает; действие после срока уже не спасает', async () => {
    expect(IDLE_MS).toBe(300_000)
    await setup()
    now += IDLE_MS - 1
    store.touch()
    now += IDLE_MS - 1
    store.checkIdle()
    expect(store.getSnapshot().status).toBe('open')
    // Ноутбук спал: первое движение мыши после пробуждения не должно открыть сейф заново.
    now += IDLE_MS
    store.touch()
    expect(store.getSnapshot().status).toBe('locked')
  })
})
