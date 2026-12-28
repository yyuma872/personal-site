import 'server-only'
import { ZodError } from 'zod'
import { ownerErrorResponse, requireOwner } from '@/server/guard'
import { clientIp } from '@/server/client-ip'
import { createRateLimiter, isOwnRequest } from '@/server/track'

// Общая обёртка /api/app/*: данные кабинета для настольного приложения (desktop/).
// Вход тот же, что в кабинете: cookie сессии Better Auth после пароля и кода. Отдельных ключей у приложения нет.
export const appJson = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
export const appError = (status: number, code: string) => appJson({ error: code }, status)

// Приложение делает 1–3 запроса на раздел. Лимит стоит до проверки входа: поток чужих запросов не доходит до базы.
// shortcut: счёт в памяти процесса, на Vercel у каждого экземпляра свой; общий счёт в БД сам бы её нагружал.
export const appLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 })

export async function appGuarded(request: Request, fn: () => Promise<unknown>): Promise<Response> {
  if (!appLimiter.hit(clientIp(request))) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
  try {
    await requireOwner()
    // Чтение безопасно и без Origin. Запись — только со своего адреса, как в /api/documents.
    if (request.method !== 'GET' && !isOwnRequest(request.headers)) return appError(403, 'forbidden')
    const data = await fn()
    return data instanceof Response ? data : appJson(data)
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    if (e instanceof ZodError) return appError(400, 'bad_request')
    throw e
  }
}

export const readJson = (request: Request): Promise<unknown> => request.json().catch(() => null)

// Действия кабинета отвечают { ok, error }: отказ превращается в 404.
export const appResult = (r: { ok: boolean }) => (r.ok ? r : appJson(r, 404))
