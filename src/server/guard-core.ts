// Чистая часть проверки владельца: без Next и без БД, чтобы проверялась юнит-тестами.

type SessionLike = { user: { email: string; twoFactorEnabled?: boolean | null } } | null

export type OwnerStatus = 401 | 403 | null

// 401 — не вошёл. 403 — вошёл, но второй фактор не настроен или это не владелец.
// Сессия после одного пароля при включённом TOTP не появляется вовсе (Better Auth выдаёт только cookie two_factor),
// поэтому «второй фактор пройден» = у пользователя twoFactorEnabled.
export function ownerStatus(session: SessionLike, ownerEmail: string): OwnerStatus {
  if (!session) return 401
  if (session.user.twoFactorEnabled !== true) return 403
  if (session.user.email.toLowerCase() !== ownerEmail.toLowerCase()) return 403
  return null
}

export class OwnerError extends Error {
  constructor(readonly status: 401 | 403) {
    super(status === 401 ? 'unauthorized' : 'forbidden')
    this.name = 'OwnerError'
  }
}

export function ownerErrorResponse(e: unknown): Response | null {
  if (!(e instanceof OwnerError)) return null
  return Response.json({ error: e.message }, { status: e.status })
}
