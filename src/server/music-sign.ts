import 'server-only'
import { createHmac } from 'node:crypto'
import { getEnv } from '@/env'
import { secretEquals } from './bot/secret'

// Временные адреса для Mini App: audio и img не умеют слать заголовок Authorization.
// Подпись HMAC от BETTER_AUTH_SECRET с отдельным префиксом назначения, id трека и сроком. Адреса не логируются.
export type Media = 'stream' | 'cover'
export const MEDIA_TTL = 6 * 3600

const signature = (purpose: Media, id: string, exp: string) => createHmac('sha256', getEnv().BETTER_AUTH_SECRET).update(`tma-music-${purpose}:v1:${id}:${exp}`).digest('base64url')

export function mediaUrl(purpose: Media, id: string, ttl = MEDIA_TTL): string {
  const exp = String(Math.floor(Date.now() / 1000) + ttl)
  return `/api/tma/music/${id}/${purpose}?exp=${exp}&sig=${signature(purpose, id, exp)}`
}

export function verifyMedia(purpose: Media, id: string, exp: string | null, sig: string | null): boolean {
  if (!exp || !sig || !/^\d{1,12}$/.test(exp) || Number(exp) * 1000 <= Date.now()) return false
  return secretEquals(sig, signature(purpose, id, exp))
}
