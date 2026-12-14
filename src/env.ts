import 'server-only'
import { z } from 'zod'

// Только серверные переменные. Полный список и назначение: docs/project/env.md.
// Переменные следующих задач (BETTER_AUTH_*, DOCS_KEK, STORAGE_*, S3_*) добавляются сюда вместе с кодом, который их читает.
const schema = z.object({
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: 'нужен URL вида postgres://user:password@host:5432/db',
  }),
})

export type Env = z.infer<typeof schema>

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source)
  if (result.success) return result.data
  // Значения не печатаем: в них пароли.
  const lines = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`)
  throw new Error(`Неверные переменные окружения (см. docs/project/env.md):\n${lines.join('\n')}`)
}

let cached: Env | undefined

export function getEnv(): Env {
  return (cached ??= parseEnv(process.env))
}
