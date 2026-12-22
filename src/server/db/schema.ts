import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  index,
  customType,
  date,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { user } from './auth-schema'

// Таблицы Better Auth генерирует CLI: `npm run auth:generate`, руками не править.
export * from './auth-schema'

// В drizzle-orm 0.45 встроенного bytea нет (он появился в v1), поэтому customType. Драйвер pg отдаёт и принимает Buffer.
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
})

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
}

export const documentCategory = pgEnum('document_category', ['certificate', 'contract', 'resume', 'other'])

// Конвертное шифрование (architecture.md §2.3): файл и название зашифрованы, открыто только служебное.
export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    category: documentCategory('category').notNull(),
    nameEnc: bytea('name_enc').notNull(),
    nameIv: bytea('name_iv').notNull(),
    mime: text('mime').notNull(),
    size: integer('size').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    dekWrapped: bytea('dek_wrapped').notNull(),
    dekIv: bytea('dek_iv').notNull(),
    iv: bytea('iv').notNull(),
    tag: bytea('tag').notNull(),
    showOnSite: boolean('show_on_site').default(false).notNull(),
    locale: text('locale'),
    ...timestamps,
  },
  (t) => [
    check('documents_size_check', sql`${t.size} between 0 and 4194304`),
    check('documents_locale_check', sql`${t.locale} in ('ru', 'en')`),
    // «На сайте» только резюме с языком, и не больше одного на язык (задача 6).
    check('documents_show_on_site_check', sql`not ${t.showOnSite} or (${t.category} = 'resume' and ${t.locale} is not null)`),
    uniqueIndex('documents_site_locale_uq').on(t.locale).where(sql`${t.showOnSite}`),
  ],
)

export const workType = pgEnum('work_type', ['web', 'bot', 'app', 'panel'])

type Localized = { ru: string; en: string }

// Поля повторяют тип Work из src/content/works.ts (задача 7 переведёт getWorks на эту таблицу).
export const works = pgTable('works', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  type: workType('type').notNull(),
  title: jsonb('title').$type<Localized>().notNull(),
  summary: jsonb('summary').$type<Localized>().notNull(),
  cover: text('cover').notNull(),
  year: integer('year').notNull(),
  stack: text('stack').array().notNull().default(sql`'{}'::text[]`),
  link: text('link'),
  showOnSite: boolean('show_on_site').default(false).notNull(),
  position: integer('position').notNull().default(0),
  ...timestamps,
})

// Расстановка главной панели: массив { id, size }; старые строки-id читает sanitizeLayout.
export const dashboardLayout = pgTable('dashboard_layout', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  widgets: jsonb('widgets').$type<unknown[]>().notNull(),
  updatedAt: timestamps.updatedAt,
})

// Защита входа по аккаунту (не по IP): счётчик неудачных паролей и последний принятый шаг TOTP.
// Строка появляется у существующего пользователя при первой неудаче или первом принятом коде. Персональных данных не содержит.
export const authGuard = pgTable('auth_guard', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  failedLogins: integer('failed_logins').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  totpLastStep: bigint('totp_last_step', { mode: 'number' }),
  // Момент включения TOTP = created_at сессии, выданной после подтверждения кода. Сессии старше не пускаются в кабинет.
  // Без часового пояса, как session.created_at (UTC): сравнение идёт в SQL без приведения типов.
  twoFactorEnabledAt: timestamp('two_factor_enabled_at'),
  updatedAt: timestamps.updatedAt,
})

// Только дата и число: ни IP, ни user-agent, ни идентификаторов.
export const orderClicks = pgTable('order_clicks', {
  day: date('day').primaryKey(),
  count: integer('count').notNull().default(0),
})

export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
})

// Ожидающая смена почты владельца: одна на пользователя. Кода в БД нет, только HMAC-SHA256 (src/server/email-change.ts).
export const emailChange = pgTable('email_change', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  newEmail: text('new_email').notNull(),
  codeHmac: text('code_hmac').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  attempts: integer('attempts').notNull().default(0),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
})

const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector',
})

// База знаний (этап 2c). content: блоки BlockNote; plain: их текст (extractPlain) для поиска.
// Конкурентность: version в условии UPDATE (savePage). Картинки лежат в хранилище под private/kb/<id>/.
export const pages = pgTable(
  'pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    parentId: uuid('parent_id').references((): AnyPgColumn => pages.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    title: text('title').notNull(),
    icon: text('icon'),
    cover: text('cover'),
    content: jsonb('content').$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
    plain: text('plain').notNull().default(''),
    search: tsvector('search').generatedAlwaysAs(sql`to_tsvector('russian', coalesce(title, '') || ' ' || coalesce(plain, ''))`),
    version: integer('version').notNull().default(1),
    ...timestamps,
  },
  (t) => [index('pages_search_idx').using('gin', t.search), index('pages_parent_idx').on(t.parentId, t.position)],
)

// Бот (этап 2d). processed_updates: идемпотентность webhook (update_id от Telegram), старше 7 дней чистит daily cron.
export const processedUpdates = pgTable('processed_updates', {
  updateId: bigint('update_id', { mode: 'number' }).primaryKey(),
  at: timestamp('at', { withTimezone: true }).defaultNow().notNull(),
})

// Уведомления владельцу: журнал всего, что отправлял notifyOwner (в том числе при сбое доставки).
export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').notNull(),
  text: text('text').notNull(),
  createdAt: timestamps.createdAt,
  readAt: timestamp('read_at', { withTimezone: true }),
})

// Служебное состояние бота: inbox_page_id (страница «Входящие»), last_update (время последнего update).
export const botStatus = pgTable('bot_status', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
})
