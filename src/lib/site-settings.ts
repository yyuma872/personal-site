import { buildOrderLink } from './order-link'

// Настройки сайта: проверка значений. Без zod: модуль попадает и в клиентский бандл (кнопка заказа).
// Значения из БД проходят те же проверки, что и ввод: мусор = значение по умолчанию.

export const SETTINGS_TAG = 'site-settings'
export const ORDER_LINK_KEY = 'order_link'
export const FAVICON_KEY = 'favicon'
export const MAX_FAVICON_BYTES = 1024 * 1024
export const FAVICON_SIZES = [64, 180] as const
export const MAX_ORDER_URL = 500

export type OrderLink = { kind: 'telegram'; username: string } | { kind: 'url'; url: string }

const USERNAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/

// name, @name, t.me/name, https://t.me/name → name.
export function parseTelegramUsername(input: string): string | null {
  const name = input.trim().replace(/^(?:(?:https:\/\/)?t\.me\/([^/]*)\/?|@?(.*))$/i, '$1$2')
  return USERNAME.test(name) ? name : null
}

// Только https и без логина с паролем в адресе.
export function parseOrderUrl(input: string): string | null {
  const raw = input.trim()
  if (!/^https:\/\//i.test(raw) || !URL.canParse(raw)) return null
  const url = new URL(raw)
  if (url.username || url.password || url.href.length > MAX_ORDER_URL) return null
  return url.href
}

export function readOrderLink(value: unknown): OrderLink | null {
  const v = (value ?? {}) as { kind?: unknown; username?: unknown; url?: unknown }
  if (v.kind === 'telegram' && typeof v.username === 'string' && USERNAME.test(v.username)) return { kind: 'telegram', username: v.username }
  if (v.kind === 'url' && typeof v.url === 'string') {
    const url = parseOrderUrl(v.url)
    if (url) return { kind: 'url', url }
  }
  return null
}

export function orderHref(link: OrderLink | null, text: string, fallbackUsername: string): string {
  if (link?.kind === 'url') return link.url
  return buildOrderLink(link?.username ?? fallbackUsername, text)
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const FAVICON_ID = new RegExp(`^${UUID}$`)
const FAVICON_FILE = new RegExp(`^${UUID}-(?:${FAVICON_SIZES.join('|')})\\.png$`)

export function readFavicon(value: unknown): string | null {
  const id = (value as { id?: unknown } | null | undefined)?.id
  return typeof id === 'string' && FAVICON_ID.test(id) ? id : null
}

export const faviconUrl = (id: string, size: (typeof FAVICON_SIZES)[number]) => `/media/site/${id}-${size}.png`
export const faviconKey = (file: string) => (FAVICON_FILE.test(file) ? `public/site/${file}` : null)
