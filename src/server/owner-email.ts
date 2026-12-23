import 'server-only'
import { eq } from 'drizzle-orm'
import { getEnv } from '@/env'
import { getDb } from './db/client'
import { siteSettings } from './db/schema'

export const OWNER_EMAIL_KEY = 'owner_email'

// Единственный источник «кто владелец»: owner_email из базы (после смены почты), иначе OWNER_EMAIL.
// Без кэша: после смены почты старая сессия не должна пройти ни разу. Ошибка БД пробрасывается.
export async function getOwnerEmail(): Promise<string> {
  const [row] = await getDb().select().from(siteSettings).where(eq(siteSettings.key, OWNER_EMAIL_KEY))
  return typeof row?.value === 'string' && row.value ? row.value.toLowerCase() : getEnv().OWNER_EMAIL
}
