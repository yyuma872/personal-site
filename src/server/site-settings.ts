import 'server-only'
import { eq } from 'drizzle-orm'
import { unstable_cache } from 'next/cache'
import { FAVICON_KEY, ORDER_LINK_KEY, readFavicon, readOrderLink, SETTINGS_TAG } from '@/lib/site-settings'
import { getDb } from './db/client'
import { siteSettings } from './db/schema'

export async function readSetting(key: string): Promise<unknown> {
  const [row] = await getDb().select().from(siteSettings).where(eq(siteSettings.key, key))
  return row?.value ?? null
}

// Публичные настройки для статических страниц. Живут до revalidateTag из server actions; раз в час — страховка.
// Ошибка БД не попадает в кэш: она ловится снаружи, и сайт показывает значения по умолчанию.
const readCached = unstable_cache(
  async () => ({ order: await readSetting(ORDER_LINK_KEY), favicon: await readSetting(FAVICON_KEY) }),
  [SETTINGS_TAG],
  { tags: [SETTINGS_TAG], revalidate: 3600 },
)

async function publicSettings() {
  try {
    return await readCached()
  } catch {
    return { order: null, favicon: null }
  }
}

export const getOrderLink = async () => readOrderLink((await publicSettings()).order)
export const getFaviconId = async () => readFavicon((await publicSettings()).favicon)
