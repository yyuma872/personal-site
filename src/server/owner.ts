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
