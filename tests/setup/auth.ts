import { URI } from 'otpauth'
import type { Auth } from '../../src/server/create-auth.ts'

// Тестовые помощники входа: пользователь с паролем и (по желанию) включённым TOTP.
// Только для тестовой БД. Секрет TOTP возвращается, чтобы тест мог считать коды через otpauth.

export function cookieHeader(setCookie: string[]): string {
  return setCookie.map((c) => c.split(';')[0]).join('; ')
}

export function totpCode(totpURI: string, timestamp = Date.now()): string {
  return URI.parse(totpURI).generate({ timestamp })
}

// Включает TOTP так же, как экран первой настройки: вход паролем → enable → проверка кода.
export async function enableTotp(auth: Auth, email: string, password: string): Promise<string> {
  const signIn = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true })
  const headers = new Headers({ cookie: cookieHeader(signIn.headers.getSetCookie()) })
  const res = await auth.api.enableTwoFactor({ body: { password, method: 'totp' }, headers })
  if (res.method !== 'totp') throw new Error('expected totp')
  const { totpURI } = res
  // Код предыдущего шага (окно принимает): шаг текущего остаётся свободным для первого входа в тестах, ведь код принимается один раз.
  await auth.api.verifyTOTP({ body: { code: totpCode(totpURI, Date.now() - 30_000) }, headers })
  return totpURI
}
