'use server'

import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { revalidateTag } from 'next/cache'
import { z } from 'zod'
import { sniffImage } from '@/lib/works'
import {
  FAVICON_KEY, FAVICON_SIZES, faviconKey, MAX_FAVICON_BYTES, ORDER_LINK_KEY, parseOrderUrl, parseTelegramUsername,
  readFavicon, SETTINGS_TAG, type OrderLink,
} from '@/lib/site-settings'
import { getDb } from './db/client'
import { siteSettings } from './db/schema'
import { finishEmailChange, startEmailChange, type EmailResult } from './email-change'
import { toIconPng } from './favicon-image'
import { requireOwner } from './guard'
import { readSetting } from './site-settings'
import { getStorage } from './storage'

// Server actions раздела «Настройки». Ошибки ввода возвращаются значением: текст исключения Next в production прячет.

type Fail = { ok: false; error: string }
const fail = (error: string): Fail => ({ ok: false, error })
const bust = () => revalidateTag(SETTINGS_TAG, { expire: 0 })

async function write(key: string, value: unknown) {
  await getDb().insert(siteSettings).values({ key, value }).onConflictDoUpdate({ target: siteSettings.key, set: { value } })
}
const remove = (key: string) => getDb().delete(siteSettings).where(eq(siteSettings.key, key))

// ----- Ссылка кнопки «Заказать» -----

const orderInput = z.object({ kind: z.enum(['telegram', 'url']), value: z.string().max(2000) })

export async function saveOrderLink(input: unknown): Promise<{ ok: true; link: OrderLink } | Fail> {
  await requireOwner()
  const parsed = orderInput.safeParse(input)
  if (!parsed.success) return fail('Неверные данные.')
  const { kind, value } = parsed.data
  let link: OrderLink
  if (kind === 'telegram') {
    const username = parseTelegramUsername(value)
    if (!username) return fail('Нужен username: 4–32 латинские буквы, цифры или _, первой буква.')
    link = { kind, username }
  } else {
    const url = parseOrderUrl(value)
    if (!url) return fail('Нужна ссылка https:// без логина и пароля, до 500 символов.')
    link = { kind, url }
  }
  await write(ORDER_LINK_KEY, link)
  bust()
  return { ok: true, link }
}

export async function resetOrderLink(): Promise<void> {
  await requireOwner()
  await remove(ORDER_LINK_KEY)
  bust()
}

// ----- Favicon лендинга -----

// Сбой уборки не отменяет уже записанную настройку: останется лишний файл.
async function dropFiles(keys: () => Promise<string[]>) {
  try {
    for (const key of await keys()) await getStorage().delete(key)
  } catch (e) {
    console.error('settings: старый favicon не удалён', (e as { code?: string }).code ?? '')
  }
}
const iconKeys = (id: string) => FAVICON_SIZES.map((size) => faviconKey(`${id}-${size}.png`)!)

export async function uploadFavicon(form: FormData): Promise<{ ok: true; id: string } | Fail> {
  await requireOwner()
  const file = form.get('file')
  if (!(file instanceof File) || !file.size) return fail('Выберите файл.')
  if (file.size > MAX_FAVICON_BYTES) return fail('Файл больше 1 МБ.')
  const original = Buffer.from(await file.arrayBuffer())
  // SVG не принимаем: он может нести скрипт. Тип только по первым байтам.
  if (!sniffImage(original)) return fail('Нужен PNG, JPG или WebP.')
  let icons: Buffer[]
  try {
    icons = await Promise.all(FAVICON_SIZES.map((size) => toIconPng(original, size)))
  } catch {
    return fail('Не удалось прочитать картинку.')
  }
  const id = randomUUID()
  const keys = iconKeys(id)
  const old = readFavicon(await readSetting(FAVICON_KEY))
  try {
    for (const [i, key] of keys.entries()) await getStorage().put(key, icons[i], 'image/png')
    await write(FAVICON_KEY, { id })
  } catch (e) {
    await dropFiles(async () => keys)
    throw e
  }
  if (old) await dropFiles(async () => iconKeys(old))
  bust()
  return { ok: true, id }
}

export async function resetFavicon(): Promise<void> {
  await requireOwner()
  await remove(FAVICON_KEY)
  await dropFiles(() => getStorage().list('public/site/'))
  bust()
}

// ----- Смена почты -----

const emailCode = z.string().transform((v) => v.replace(/\s/g, '')).pipe(z.string().regex(/^\d{6}$/))
const startInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(128),
  code: emailCode,
})

export async function requestEmailChange(input: unknown): Promise<EmailResult> {
  const { user } = await requireOwner()
  const parsed = startInput.safeParse(input)
  if (!parsed.success) return fail('Проверьте почту, пароль и 6 цифр из приложения.')
  return startEmailChange(user, parsed.data)
}

export async function confirmEmailChange(input: unknown): Promise<EmailResult> {
  const { user, session } = await requireOwner()
  const parsed = z.object({ code: emailCode }).safeParse(input)
  if (!parsed.success) return fail('Введите 6 цифр из письма.')
  return finishEmailChange(user, session.token, parsed.data.code)
}
