import { routing } from './routing'

// Первый сегмент похож на код языка (de, pt-BR), но такой локали нет. Такие пути proxy не уводит на /ru/…,
// и Next сразу отдаёт 404 (у [locale] dynamicParams = false). Своих страниц с двухбуквенным именем на сайте нет.
const LOCALE_LIKE = /^[a-z]{2}(-[a-z]{2})?$/i

export function isForeignLocale(pathname: string): boolean {
  const first = pathname.split('/')[1] ?? ''
  return LOCALE_LIKE.test(first) && !(routing.locales as readonly string[]).includes(first)
}
