// Общее для сервера и клиента: типы, подписи разделов, лимиты, форматирование.

export const MAX_DOC_BYTES = 4 * 1024 * 1024

export const DOC_MIMES = ['application/pdf', 'image/png', 'image/jpeg'] as const
export type DocMime = (typeof DOC_MIMES)[number]

export const CATEGORIES = ['certificate', 'contract', 'resume', 'other'] as const
export type Category = (typeof CATEGORIES)[number]
export const CAT_LABEL: Record<Category, string> = { certificate: 'Сертификаты', contract: 'Договоры', resume: 'Резюме', other: 'Прочее' }
export const CAT_ONE: Record<Category, string> = { certificate: 'Сертификат', contract: 'Договор', resume: 'Резюме', other: 'Файл' }

export const SITE_LOCALES = ['ru', 'en'] as const
export type SiteLocale = (typeof SITE_LOCALES)[number]

export type DocItem = {
  id: string
  name: string
  category: Category
  mime: string
  size: number
  createdAt: string
  showOnSite: boolean
  locale: SiteLocale | null
}

export const EXT_LABEL: Record<string, string> = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPG' }

export function fmtSize(bytes: number): string {
  const kb = bytes / 1024
  if (kb < 1000) return `${Math.max(1, Math.round(kb))} КБ`
  return `${(kb / 1024).toFixed(1).replace('.', ',')} МБ`
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Almaty' }).replace(/\.? г\.$/, '').replace('.', '')
}
