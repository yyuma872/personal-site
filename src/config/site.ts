// Константы сайта в одном месте.

// Монограмма владельца в капсуле и меню. Заглушка до ответа владельца: заменить здесь одной правкой.
export const MONOGRAM = 'ИФ'
// Wordmark и девиз владельца.
export const BRAND = 'DEPLOY'

export const TG_FALLBACK = 'your_username'

// Username для t.me без @. Без переменной ставится заглушка, в dev с предупреждением.
export function resolveTgUsername(value: string | undefined, nodeEnv: string | undefined): string {
  const name = value?.trim().replace(/^@/, '')
  if (name) return name
  if (nodeEnv === 'development') console.warn(`NEXT_PUBLIC_TG_USERNAME не задан, ссылка заказа ведёт на t.me/${TG_FALLBACK}`)
  return TG_FALLBACK
}

// process.env.NEXT_PUBLIC_* записан буквально: Next подставляет значение при сборке.
export const tgUsername = resolveTgUsername(process.env.NEXT_PUBLIC_TG_USERNAME, process.env.NODE_ENV)
