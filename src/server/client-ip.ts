import { isIP } from 'node:net'
import type { BetterAuthOptions } from 'better-auth'
import { getIP } from 'better-auth/api'

// Откуда брать IP клиента. Один источник для Better Auth (лимит входа) и для своих лимитеров (track, documents).
// Задаётся TRUSTED_PROXY (docs/project/env.md):
//   пусто       прокси нет: заголовкам не верим, все запросы делят один ключ (адрес сокета Next в Request не передаёт);
//   nginx       X-Real-IP, который прокси перезаписывает адресом соединения;
//   vercel      X-Vercel-Forwarded-For, его ставит платформа;
//   cloudflare  CF-Connecting-IP (сервер должен быть доступен только через Cloudflare);
//   список IP или CIDR через запятую: цепочка X-Forwarded-For разбирается справа, эти адреса пропускаются.
// Без server-only: модуль грузит create-auth.ts, а его и скрипты node.

type IpAddressOptions = NonNullable<NonNullable<BetterAuthOptions['advanced']>['ipAddress']>

const PRESETS: Record<string, IpAddressOptions> = {
  '': { ipAddressHeaders: [] },
  nginx: { ipAddressHeaders: ['x-real-ip'] },
  vercel: { ipAddressHeaders: ['x-vercel-forwarded-for'] },
  cloudflare: { ipAddressHeaders: ['cf-connecting-ip'] },
}

function isCidr(value: string): boolean {
  const [ip, prefix, extra] = value.split('/')
  const family = isIP(ip)
  if (!family || extra !== undefined) return false
  if (prefix === undefined) return true
  return /^\d+$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128)
}

// null — значение не понято. Проверяется в env.ts при старте.
export function parseTrustedProxy(raw: string | undefined): IpAddressOptions | null {
  const value = (raw ?? '').trim().toLowerCase()
  if (value in PRESETS) return PRESETS[value]
  const list = value.split(',').map((s) => s.trim())
  if (!list.every(isCidr)) return null
  return { ipAddressHeaders: ['x-forwarded-for'], trustedProxies: list }
}

export function ipAddressOptions(raw: string | undefined): IpAddressOptions {
  const parsed = parseTrustedProxy(raw)
  if (!parsed) throw new Error('TRUSTED_PROXY: нужно пусто, nginx, vercel, cloudflare или список IP/CIDR через запятую')
  return parsed
}

// Ключ для лимитера: IP по тем же правилам, что у Better Auth (getIP), или общий ключ, если IP не определён.
export function clientIp(req: Request, trustedProxy = process.env.TRUSTED_PROXY): string {
  return getIP(req, { advanced: { ipAddress: ipAddressOptions(trustedProxy) } }) ?? 'shared'
}
