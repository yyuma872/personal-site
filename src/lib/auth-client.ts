import { createAuthClient } from 'better-auth/react'
import { twoFactorClient } from 'better-auth/client/plugins'

// Клиент для экрана входа. baseURL не задан: запросы идут на тот же origin (/api/auth).
// onTwoFactorRedirect не нужен: экран сам смотрит на twoFactorRedirect в ответе входа.
export const authClient = createAuthClient({ plugins: [twoFactorClient()] })
