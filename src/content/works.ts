import { unstable_cache } from 'next/cache'
import type { routing } from '@/i18n/routing'

export type Locale = (typeof routing.locales)[number]

export type Work = {
  id: string
  title: Record<Locale, string>
  type: 'web' | 'bot' | 'app' | 'panel'
  summary: Record<Locale, string>
  // «вид-вариант» (site-0) для рисованной обложки или путь /media/works/<id>/<файл> для загруженной.
  cover: string
  year: number
  stack: string[]
  link?: string
  showOnSite: boolean
}

export const WORKS_TAG = 'works'

// Если БД недоступна (сборка без DATABASE_URL, CI без БД), сайт получает пустой список и не падает.
export async function safeWorks(read: () => Promise<Work[]>): Promise<Work[]> {
  try {
    return (await read()).filter((w) => w.showOnSite)
  } catch {
    return []
  }
}

// Ошибка выбрасывается из кэшируемой функции, а не прячется внутри: пустой ответ не должен попасть в кэш.
// Результат живёт до revalidateTag('works', …) из server actions кабинета; revalidate раз в час — страховка на случай
// правок БД мимо кабинета (npm run seed:works, ручной SQL) и пустого списка, попавшего в кэш при сборке.
const readCached = unstable_cache(
  async () => (await import('@/server/works-store')).listAllWorks(),
  ['works-list'],
  { tags: [WORKS_TAG], revalidate: 3600 },
)

// locale пока не фильтрует (тексты есть на всех языках); параметр оставлен ради будущих переводов по требованию.
export function getWorks(locale: Locale): Promise<Work[]> {
  void locale
  return safeWorks(readCached)
}
