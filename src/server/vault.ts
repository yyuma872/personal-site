'use server'

import { and, eq, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { SECRET_TITLE } from '@/lib/kb'
import { MIN_ITERATIONS } from '@/lib/vault/crypto'
import { getDb } from './db/client'
import { notifyOwner } from './bot/notify'
import { pages, vault, vaultHistory, vaultItems } from './db/schema'
import { requireOwner } from './guard'

// Сейф: сервер хранит обёртки ключа и шифротекст и ничего из этого не может прочитать. Шифрование: src/lib/vault/crypto.ts.
// Проверка формы строгая: всё, что не похоже на шифротекст (в том числе случайно присланный открытый текст), отклоняется.
const MAX_CIPHERTEXT = 128 * 1024 + 16
const id = z.string().uuid()
const version = z.number().int().min(1)
const bytes = (ok: (n: number) => boolean) => z.base64().refine((s) => ok(Buffer.byteLength(s, 'base64')), 'неверная длина')
const exactly = (n: number) => bytes((x) => x === n)
const wrap = z.object({ iterations: z.number().int().min(MIN_ITERATIONS).max(10_000_000), salt: exactly(16), iv: exactly(12), key: exactly(48) })
const wraps = z.object({ password: wrap, recovery: wrap })
const sealed = z.object({ iv: exactly(12), ciphertext: bytes((n) => n > 16 && n <= MAX_CIPHERTEXT && n % 1024 === 16) })

const b64 = (b: Buffer) => b.toString('base64')
const buf = (s: string) => Buffer.from(s, 'base64')
const itemCols = { id: vaultItems.pageId, version: vaultItems.version, iv: vaultItems.iv, ciphertext: vaultItems.ciphertext }
const toItem = (r: { id: string; version: number; iv: Buffer; ciphertext: Buffer }) => ({ id: r.id, version: r.version, iv: b64(r.iv), ciphertext: b64(r.ciphertext) })

export async function getVault() {
  await requireOwner()
  const [row] = await getDb().select({ version: vault.version, password: vault.password, recovery: vault.recovery }).from(vault)
  return row ?? null
}

// Ответ мог потеряться по дороге: повтор с теми же обёртками — успех, иначе владелец не узнал бы, какой код действует.
async function sameWraps(input: z.infer<typeof wraps>): Promise<{ version: number } | null> {
  const [row] = await getDb().select().from(vault)
  return row && row.password.key === input.password.key && row.recovery.key === input.recovery.key ? { version: row.version } : null
}

export async function createVault(input: unknown): Promise<{ version: number } | { exists: true }> {
  await requireOwner()
  const data = wraps.parse(input)
  const [row] = await getDb().insert(vault).values(data).onConflictDoNothing().returning({ version: vault.version })
  return row ?? (await sameWraps(data)) ?? { exists: true }
}

export async function replaceVault(input: unknown): Promise<{ version: number } | { conflict: true }> {
  await requireOwner()
  const { version: from, ...data } = wraps.extend({ version }).parse(input)
  const row = await getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(vault).where(eq(vault.version, from)).for('update')
    if (!old) return null
    const wrapped = { password: old.password, recovery: old.recovery }
    // Номер может повториться, если сейф удалили вручную и создали заново.
    await tx.insert(vaultHistory).values({ version: old.version, ...wrapped }).onConflictDoUpdate({ target: vaultHistory.version, set: { ...wrapped, replacedAt: sql`now()` } })
    const [next] = await tx
      .update(vault)
      .set({ ...data, version: sql`${vault.version} + 1`, updatedAt: sql`now()` })
      .where(eq(vault.version, from))
      .returning({ version: vault.version })
    return next
  })
  if (row) await notifyOwner('vault', 'Мастер-пароль сейфа сменён, прежний код восстановления больше не действует. Если это были не вы, завершите чужие сессии и верните прежние данные: docs/project/env.md, «Восстановление доступа».')
  return row ?? (await sameWraps(data)) ?? { conflict: true }
}

export async function listSecrets() {
  await requireOwner()
  return (await getDb().select(itemCols).from(vaultItems)).map(toItem)
}

export async function getSecret(input: unknown) {
  await requireOwner()
  const [row] = await getDb().select(itemCols).from(vaultItems).where(eq(vaultItems.pageId, id.parse(input)))
  return row ? toItem(row) : null
}

// id придумывает браузер: он входит в проверяемые данные шифротекста, поэтому нужен до сохранения.
export async function createSecret(input: unknown) {
  await requireOwner()
  const data = sealed.extend({ id, parentId: id.nullable() }).parse(input)
  return getDb().transaction(async (tx) => {
    if (!(await tx.$count(vault))) throw new Error('сейф не создан')
    if (data.parentId) {
      const [p] = await tx.select({ kind: pages.kind }).from(pages).where(eq(pages.id, data.parentId))
      if (!p || p.kind === 'secret') throw new Error('сюда нельзя добавить запись')
    }
    const siblings = data.parentId ? eq(pages.parentId, data.parentId) : isNull(pages.parentId)
    const [row] = await tx
      .insert(pages)
      .values({ id: data.id, parentId: data.parentId, kind: 'secret', title: SECRET_TITLE, position: sql`(select coalesce(max(${pages.position}) + 1, 0) from ${pages} where ${siblings})` })
      .returning({ id: pages.id, parentId: pages.parentId, title: pages.title, icon: pages.icon, position: pages.position, kind: pages.kind, createdAt: pages.createdAt, updatedAt: pages.updatedAt })
    await tx.insert(vaultItems).values({ pageId: data.id, iv: buf(data.iv), ciphertext: buf(data.ciphertext) })
    return { ...row, tagIds: [] as string[] }
  })
}

export async function saveSecret(input: unknown): Promise<{ version: number; updatedAt: Date } | { conflict: true }> {
  await requireOwner()
  const data = sealed.extend({ id, version }).parse(input)
  const iv = buf(data.iv)
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(vaultItems)
      .set({ iv, ciphertext: buf(data.ciphertext), version: sql`${vaultItems.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(vaultItems.pageId, data.id), eq(vaultItems.version, data.version)))
      .returning({ version: vaultItems.version, updatedAt: vaultItems.updatedAt })
    if (row) {
      await tx.update(pages).set({ updatedAt: sql`now()` }).where(eq(pages.id, data.id))
      return row
    }
    // Тот же IV уже в базе: это повтор сохранения, ответ на которое не дошёл.
    const [now] = await tx.select({ iv: vaultItems.iv, version: vaultItems.version, updatedAt: vaultItems.updatedAt }).from(vaultItems).where(eq(vaultItems.pageId, data.id))
    return now?.iv.equals(iv) ? { version: now.version, updatedAt: now.updatedAt } : { conflict: true }
  })
}
