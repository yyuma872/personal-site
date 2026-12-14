import 'server-only'
import { z } from 'zod'
import { decodeKek } from '@/server/crypto/kek'

// Только серверные переменные. Полный список и назначение: docs/project/env.md.
// Переменные следующих задач (BETTER_AUTH_*) добавляются сюда вместе с кодом, который их читает.
const common = z.object({
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: 'нужен URL вида postgres://user:password@host:5432/db',
  }),
  DOCS_KEK: z.string({ error: 'обязателен: 32 байта в base64 (openssl rand -base64 32)' }).transform((value, ctx) => {
    const key = decodeKek(value)
    if (key) return key
    ctx.addIssue({ code: 'custom', message: 'нужно ровно 32 байта в base64 (openssl rand -base64 32)' })
    return z.NEVER
  }),
})

const required = (name: string) => z.string({ error: `обязателен при STORAGE_DRIVER=s3` }).min(1, `${name} пуст`)

const storage = z.discriminatedUnion(
  'STORAGE_DRIVER',
  [
    z.object({
      STORAGE_DRIVER: z.literal('fs'),
      STORAGE_FS_DIR: z.string().min(1).default('.data/storage'),
    }),
    z.object({
      STORAGE_DRIVER: z.literal('s3'),
      S3_ENDPOINT: z.url({ protocol: /^https?$/, error: 'нужен URL вида https://host' }),
      S3_BUCKET: required('S3_BUCKET'),
      S3_ACCESS_KEY_ID: required('S3_ACCESS_KEY_ID'),
      S3_SECRET_ACCESS_KEY: required('S3_SECRET_ACCESS_KEY'),
      S3_REGION: z.string().min(1).default('auto'),
    }),
  ],
  { error: 'нужно fs или s3' },
)

const schema = z.intersection(common, storage)

export type Env = z.infer<typeof schema>

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source)
  if (result.success) return result.data
  // Значения не печатаем: в них пароли и ключи.
  const lines = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`)
  throw new Error(`Неверные переменные окружения (см. docs/project/env.md):\n${lines.join('\n')}`)
}

let cached: Env | undefined

export function getEnv(): Env {
  return (cached ??= parseEnv(process.env))
}
