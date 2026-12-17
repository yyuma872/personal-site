import type { BetterAuthOptions } from 'better-auth'
import { twoFactor } from 'better-auth/plugins'

export const MIN_PASSWORD_LENGTH = 12

// Не больше 5 попыток в минуту с одного IP на вход паролем и на каждый шаг второго фактора.
const ATTEMPTS = { window: 60, max: 5 }

// Общие опции для рабочего auth (create-auth.ts) и для CLI-генерации таблиц (auth.cli.ts):
// всё, что влияет на схему БД (плагины, rateLimit.storage), задаётся только здесь.
export const authOptions = {
  appName: 'personal-site',
  // Регистрации нет: владелец создаётся командой npm run owner:create (src/server/owner.ts).
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD_LENGTH },
  // Кабинет с личными документами: украденная cookie живёт не больше 3 дней, продление не чаще раза в сутки (env.md).
  session: { expiresIn: 3 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  plugins: [
    // Резервных кодов 10 (значение по умолчанию). Блокировка аккаунта после 10 неверных кодов
    // на 15 минут тоже по умолчанию: она считает ошибки на аккаунт, rate limit ниже — на IP.
    twoFactor({ issuer: 'Кабинет' }),
  ],
  rateLimit: {
    // По умолчанию лимит включён только в production; здесь всегда, чтобы тесты проверяли то же поведение.
    enabled: true,
    // В БД, а не в памяти: переживает перезапуск и общий для нескольких экземпляров.
    storage: 'database',
    customRules: {
      '/sign-in/email': ATTEMPTS,
      '/two-factor/*': ATTEMPTS,
    },
  },
} satisfies BetterAuthOptions
