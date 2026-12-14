import type { BetterAuthOptions } from 'better-auth'
import { twoFactor } from 'better-auth/plugins'

// Общие опции для рабочего auth.ts и для CLI-генерации таблиц (auth.cli.ts).
// Задача 3 добавит rate limit, cookie и прочее.
export const authOptions = {
  appName: 'personal-site',
  emailAndPassword: { enabled: true, disableSignUp: true },
  plugins: [twoFactor()],
} satisfies BetterAuthOptions
