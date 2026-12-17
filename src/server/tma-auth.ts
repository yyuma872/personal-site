import 'server-only'
import { parse, validate } from '@tma.js/init-data-node'
import { getEnv } from '@/env'

// Вход Mini App: заголовок `Authorization: tma <initData>`. Подпись проверяется на сервере по токену бота,
// срок жизни initData один час, user.id берётся только из проверенных данных.
const MAX_AGE_SECONDS = 3600

export class TmaAuthError extends Error {
  constructor(readonly status: 401 | 403 | 503) {
    super(status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' : 'unavailable')
    this.name = 'TmaAuthError'
  }
}

export function verifyTma(header: string | null, token: string | undefined, ownerId: number | undefined): number {
  if (!token || !ownerId) throw new TmaAuthError(503)
  if (!header?.startsWith('tma ')) throw new TmaAuthError(401)
  const raw = header.slice(4)
  if (!raw) throw new TmaAuthError(401)
  let id: number | undefined
  try {
    validate(raw, token, { expiresIn: MAX_AGE_SECONDS })
    id = parse(raw).user?.id
  } catch {
    throw new TmaAuthError(401)
  }
  if (id === undefined) throw new TmaAuthError(401)
  if (id !== ownerId) throw new TmaAuthError(403)
  return id
}

export function requireTmaOwner(request: Request): number {
  const env = getEnv()
  return verifyTma(request.headers.get('authorization'), env.TELEGRAM_BOT_TOKEN, env.OWNER_TG_ID)
}

export function tmaErrorResponse(e: unknown): Response | null {
  return e instanceof TmaAuthError ? Response.json({ error: e.message }, { status: e.status }) : null
}
