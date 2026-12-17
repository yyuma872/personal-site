'use server'

import { headers } from 'next/headers'
import { z } from 'zod'
import { isAPIError } from 'better-auth/api'
import { getAuth } from '@/server/auth'
import { totpQrSvg, totpSecret } from '@/server/totp-qr'

export type SetupResult =
  | { ok: true; qr: string; secret: string; backupCodes: string[] }
  | { ok: false; error: 'password' | 'session' | 'enabled' }

const Password = z.string().min(1).max(128)

// Первая настройка TOTP: только для вошедшего паролем пользователя, у которого второй фактор ещё не включён.
// Пароль проверяет сам Better Auth (enableTwoFactor). Секрет и QR не покидают сервер иначе как в ответе этому пользователю;
// twoFactorEnabled станет true только после верного кода (verify-totp на клиенте, под rate limit).
export async function startTotpSetup(password: unknown): Promise<SetupResult> {
  const parsed = Password.safeParse(password)
  if (!parsed.success) return { ok: false, error: 'password' }
  const h = await headers()
  const session = await getAuth().api.getSession({ headers: h })
  if (!session) return { ok: false, error: 'session' }
  if (session.user.twoFactorEnabled) return { ok: false, error: 'enabled' }
  try {
    const res = await getAuth().api.enableTwoFactor({ body: { password: parsed.data, method: 'totp' }, headers: h })
    if (res.method !== 'totp') throw new Error('expected totp')
    const { totpURI, backupCodes } = res
    const svg = await totpQrSvg(totpURI)
    return {
      ok: true,
      qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
      secret: totpSecret(totpURI),
      backupCodes,
    }
  } catch (e) {
    if (isAPIError(e) && e.body?.code === 'INVALID_PASSWORD') return { ok: false, error: 'password' }
    if (isAPIError(e) && e.body?.code === 'TOTP_ALREADY_ENABLED') return { ok: false, error: 'enabled' }
    throw e
  }
}
