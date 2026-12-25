import 'server-only'
import { z } from 'zod'
// Пути с расширением .ts: модуль запускает и scripts/check-env.ts (node без сборки).
import { decodeKek } from './server/crypto/kek.ts'
import { parseTrustedProxy } from './server/client-ip.ts'

// Пустая строка в .env = переменная не задана. Пробелы и перенос строки по краям остаются от вставки, их убираем.
const optional = <T extends z.ZodType>(t: T) => z.preprocess((v) => (typeof v === 'string' ? v.trim() || undefined : v), t.optional())

// Только серверные переменные. Полный список и назначение: docs/project/env.md.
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
  // Better Auth читает эти две переменные и сам; здесь проверка при старте и явная передача в createAuth.
  BETTER_AUTH_SECRET: z
    .string({ error: 'обязателен: openssl rand -base64 32' })
    .min(32, 'нужно не меньше 32 символов (openssl rand -base64 32)'),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/, error: 'нужен базовый URL сайта, например http://localhost:3000' }),
  // Единственный пользователь кабинета: requireOwner сверяет почту сессии с этой.
  OWNER_EMAIL: z
    .string({ error: 'обязателен: почта владельца' })
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'нужна почта вида name@example.com' })),
  // Откуда брать IP клиента для лимитов (src/server/client-ip.ts). Пусто: прокси нет, заголовкам не верим.
  TRUSTED_PROXY: z
    .string()
    .default('')
    .refine((v) => parseTrustedProxy(v) !== null, 'нужно пусто, nginx, vercel, cloudflare или список IP/CIDR через запятую'),
  // Хранить заявки с формы: решение владельца 2026-12-25. Базу и бэкапы нужно перенести в Казахстан (docs/project/legal/site-notes.md).
  // off: форма открывает Telegram с готовым текстом, а /api/leads ничего не принимает.
  LEADS_STORE: z.enum(['on', 'off'], { error: 'нужно on или off' }).default('on'),
  // Бот и Mini App (этап 2d). Без них сайт и кабинет работают, а /api/bot и /api/cron/daily отвечают 503.
  TELEGRAM_BOT_TOKEN: optional(z.string().regex(/^\d+:[\w-]{8,}$/, 'нужен токен от @BotFather вида 123456:ABC...')),
  TELEGRAM_WEBHOOK_SECRET: optional(z.string().regex(/^[\w-]{1,256}$/, 'только A-Z a-z 0-9 _ -, до 256 символов')),
  OWNER_TG_ID: optional(z.coerce.number({ error: 'нужен числовой id владельца в Telegram (узнать у @userinfobot), не @имя' }).int().positive('нужно положительное целое: числовой id владельца в Telegram')),
  CRON_SECRET: optional(z.string().min(16, 'нужно не меньше 16 символов (openssl rand -base64 32)')),
  // Письма с кодом смены почты. Без SMTP_URL и MAIL_FROM смена почты выключена. MAIL_CAPTURE_FILE: только для тестов (mail-mode.ts).
  SMTP_URL: optional(z.url({ protocol: /^smtps?$/, error: 'нужен URL вида smtps://user:password@host:465' })),
  MAIL_FROM: optional(z.string().max(200).regex(/^[^\r\n]*@[^\r\n]*$/, 'нужен адрес отправителя')),
  MAIL_CAPTURE_FILE: optional(z.string()),
  // Синхронизация проектов: токен только на чтение. Без него видны лишь публичные репозитории.
  // Только видимые ASCII: значение уходит в заголовок. Строже нельзя: переменную с этим именем ставят и CI, и облачные среды.
  GITHUB_TOKEN: optional(z.string().regex(/^[!-~]+$/, 'нужен токен GitHub без пробелов')),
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
