import { isAPIError } from 'better-auth/api'
import { MIN_PASSWORD_LENGTH } from './auth-options.ts'
import type { Auth } from './create-auth.ts'

// Создание владельца в обход закрытой регистрации (disableSignUp блокирует и серверный signUpEmail).
// Тот же путь, что у createUser в плагине admin Better Auth: хеш пароля из ctx.password (scrypt) и аккаунт credential.

export function checkNewPassword(password: string, repeat: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Пароль короче ${MIN_PASSWORD_LENGTH} символов`
  if (password !== repeat) return 'Пароли не совпадают'
  return null
}

export async function createOwner(
  auth: Auth,
  { email, password, name = 'Владелец' }: { email: string; password: string; name?: string },
): Promise<'created' | 'exists'> {
  const problem = checkNewPassword(password, password)
  if (problem) throw new Error(problem)
  const ctx = await auth.$context
  const normalized = email.trim().toLowerCase()
  const found = await ctx.internalAdapter.findUserByEmail(normalized, { includeAccounts: true })
  if (found?.accounts.some((a) => a.providerId === 'credential')) return 'exists'
  const hash = await ctx.password.hash(password)
  // Пользователь без пароля бывает только после сбоя между двумя вставками: дописываем аккаунт.
  const user = found?.user ?? (await ctx.internalAdapter.createUser({ email: normalized, name, emailVerified: true }, { method: 'admin' }))
  await ctx.internalAdapter.linkAccount({ providerId: 'credential', accountId: user.id, userId: user.id, password: hash })
  return 'created'
}

// Почта для npm run owner:create. owner_email из site_settings (после смены почты) сильнее OWNER_EMAIL,
// а другая почта в аргументе — конфликт: второго владельца для старого адреса не создаём.
export function ownerEmailForScript(arg: string | undefined, stored: string | undefined, env: string | undefined): { email: string; conflict?: string } {
  const email = (arg ?? stored ?? env ?? '').trim().toLowerCase()
  const current = stored?.trim().toLowerCase()
  return current && email !== current ? { email, conflict: current } : { email }
}

const cookieOf = (h: Headers) => new Headers({ cookie: h.getSetCookie().map((c) => c.split(';')[0]).join('; ') })

export type OwnerTotpSetup = {
  totpURI: string
  backupCodes: string[]
  // true: код верный, TOTP включён, сессия скрипта закрыта. false: код неверный, можно ввести ещё раз.
  confirm(code: string): Promise<boolean>
}

// Настройка TOTP из npm run owner:create (M1 аудита 2b): тот же путь Better Auth, что у экрана первой настройки
// (enableTwoFactor → verifyTOTP, секрет и резервные коды шифруются и пишутся в БД им самим), но без браузера.
// Временная сессия скрипта живёт до подтверждения кода; после него хук auth-guard удаляет остальные сессии,
// а новую скрипт закрывает сам.
export async function beginOwnerTotp(auth: Auth, { email, password }: { email: string; password: string }): Promise<OwnerTotpSetup> {
  const signIn = await auth.api.signInEmail({ body: { email: email.trim().toLowerCase(), password }, returnHeaders: true })
  if ('twoFactorRedirect' in signIn.response) throw new Error('TOTP уже включён')
  const headers = cookieOf(signIn.headers)
  const res = await auth.api.enableTwoFactor({ body: { password, method: 'totp' }, headers })
  if (res.method !== 'totp') throw new Error('expected totp')
  return {
    totpURI: res.totpURI,
    backupCodes: res.backupCodes,
    async confirm(code) {
      try {
        const verified = await auth.api.verifyTOTP({ body: { code: code.replace(/\s/g, '') }, headers, returnHeaders: true })
        await auth.api.signOut({ headers: cookieOf(verified.headers) })
        return true
      } catch (e) {
        if (isAPIError(e) && e.statusCode === 401) return false
        throw e
      }
    },
  }
}
