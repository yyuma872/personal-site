import { getWorks, type Locale } from '@/content/works'
import { withArt, type ShownWork } from './types'

export type Card = ShownWork & { art: string; seed: number }

// Работы из базы с текстами на языке страницы, рисунком обложки и номером рельефа под ним.
export async function shownWorks(locale: Locale): Promise<Card[]> {
  const works = (await getWorks(locale)).map((w) => ({ id: w.id, type: w.type, cover: w.cover, year: w.year, stack: w.stack, link: w.link, title: w.title[locale], summary: w.summary[locale] }))
  return withArt(works).map((w, i) => ({ ...w, seed: i + 1 }))
}
