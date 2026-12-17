import 'server-only'
import { clientIp } from '@/server/client-ip'
import { requireTmaOwner, tmaErrorResponse } from '@/server/tma-auth'
import { createRateLimiter } from '@/server/track'

export const tmaLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 })

export const tmaError = (status: number, code: string) => Response.json({ error: code }, { status })

// Общая обёртка маршрутов Mini App: лимит по IP, потом проверка initData.
export async function tmaGuarded(request: Request, fn: () => Promise<Response>): Promise<Response> {
  if (!tmaLimiter.hit(clientIp(request))) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
  try {
    requireTmaOwner(request)
  } catch (e) {
    const res = tmaErrorResponse(e)
    if (res) return res
    throw e
  }
  return fn()
}

export class BodyTooLarge extends Error {}

// Читает тело потоком и обрывает, как только оно превысило лимит (Content-Length может не прийти).
export async function readLimited(request: Request, max: number): Promise<Buffer> {
  if (Number(request.headers.get('content-length') ?? 0) > max) throw new BodyTooLarge()
  if (!request.body) return Buffer.alloc(0)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel()
      throw new BodyTooLarge()
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}
