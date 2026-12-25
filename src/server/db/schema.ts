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
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { LEAD_STATUSES } from '../../lib/dashboard/leads'
import { PAGE_KINDS, SECRET_TITLE } from '../../lib/kb'
import { LEAD_KINDS } from '../../lib/leads'
import { PROJECT_STATUSES, STAGE_STATUSES } from '../../lib/projects/types'
import type { Wrap } from '../../lib/vault/crypto'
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

// en остался в старых строках, сайт его не показывает.
type Localized = { ru: string; en?: string }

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

// secret — защищённая паролем страница (сейф), через createPage не создаётся.
export const pageKind = pgEnum('page_kind', PAGE_KINDS)

// База знаний (этап 2c). content: блоки BlockNote; plain: их текст (extractPlain) для поиска.
// Конкурентность: version в условии UPDATE (savePage). Картинки лежат в хранилище под private/kb/<id>/.
export const pages = pgTable(
  'pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    parentId: uuid('parent_id').references((): AnyPgColumn => pages.id, { onDelete: 'cascade' }),
    kind: pageKind('kind').notNull().default('page'),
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
  (t) => [
    index('pages_search_idx').using('gin', t.search),
    index('pages_parent_idx').on(t.parentId, t.position),
    // Последний рубеж сейфа: какой бы код ни писал в pages, открытый текст в защищённую запись не ляжет.
    check(
      'pages_secret_empty_check',
      sql`${t.kind} <> 'secret' or (${t.title} = ${sql.raw(`'${SECRET_TITLE}'`)} and ${t.icon} is null and ${t.cover} is null and ${t.plain} = '' and ${t.content} = '[]'::jsonb)`,
    ),
  ],
)

// Сейф: одна строка. Ключ сейфа, обёрнутый в браузере паролем и кодом восстановления; ни пароля, ни кода, ни ключа сервер не видит.
export const vault = pgTable(
  'vault',
  {
    id: smallint('id').primaryKey().default(1),
    password: jsonb('password').$type<Wrap>().notNull(),
    recovery: jsonb('recovery').$type<Wrap>().notNull(),
    version: integer('version').notNull().default(1),
    ...timestamps,
  },
  (t) => [check('vault_single_check', sql`${t.id} = 1`)],
)

// Прежние обёртки ключа. Замену можно сделать с украденной сессией, не зная пароля: отсюда их возвращают. Чистит daily cron.
export const vaultHistory = pgTable('vault_history', {
  version: integer('version').primaryKey(),
  password: jsonb('password').$type<Wrap>().notNull(),
  recovery: jsonb('recovery').$type<Wrap>().notNull(),
  replacedAt: timestamp('replaced_at', { withTimezone: true }).defaultNow().notNull(),
})

// Содержимое защищённых записей: AES-256-GCM, открытый текст дополнен до блоков 1 КБ (плюс 16 байт метки).
export const vaultItems = pgTable(
  'vault_items',
  {
    pageId: uuid('page_id').primaryKey().references(() => pages.id, { onDelete: 'cascade' }),
    ciphertext: bytea('ciphertext').notNull(),
    iv: bytea('iv').notNull(),
    version: integer('version').notNull().default(1),
    ...timestamps,
  },
  (t) => [
    check('vault_items_iv_check', sql`octet_length(${t.iv}) = 12`),
    check('vault_items_ciphertext_check', sql`octet_length(${t.ciphertext}) > 16 and octet_length(${t.ciphertext}) % 1024 = 16`),
  ],
)

// Теги базы знаний. Имя уникально без учёта регистра, цвет из TAG_COLORS (проверяет zod).
export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    color: text('color').notNull(),
  },
  (t) => [uniqueIndex('tags_name_uq').on(sql`lower(${t.name})`), check('tags_name_check', sql`char_length(${t.name}) between 1 and 40`)],
)

export const pageTags = pgTable(
  'page_tags',
  {
    pageId: uuid('page_id').notNull().references(() => pages.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.tagId] }), index('page_tags_tag_idx').on(t.tagId)],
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

// Проекты. Коммиты и состояние синхронизации — копия из GitHub: пересобирается заново, поэтому при смене repo удаляется.
export const projectStatus = pgEnum('project_status', PROJECT_STATUSES)
export const stageStatus = pgEnum('stage_status', STAGE_STATUSES)
const projectRef = () => uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' })

export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  status: projectStatus('status').notNull().default('idea'),
  repo: text('repo'), // owner/name, проверяет isRepo
  color: text('color').notNull().default('gray'), // из PROJECT_COLORS, проверяет zod
  startedAt: date('started_at'),
  dueAt: date('due_at'),
  position: integer('position').notNull().default(0),
  ...timestamps,
})

export const projectStages = pgTable(
  'project_stages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: projectRef(),
    title: text('title').notNull(),
    status: stageStatus('status').notNull().default('todo'),
    position: integer('position').notNull().default(0),
    doneAt: timestamp('done_at', { withTimezone: true }),
  },
  (t) => [index('project_stages_project_idx').on(t.projectId, t.position)],
)

export const projectCommits = pgTable(
  'project_commits',
  {
    projectId: projectRef(),
    sha: text('sha').notNull(),
    author: text('author').notNull(),
    login: text('login'),
    message: text('message').notNull(), // до 500 символов
    committedAt: timestamp('committed_at', { withTimezone: true }).notNull(),
    additions: integer('additions'),
    deletions: integer('deletions'),
    url: text('url').notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.sha] }), index('project_commits_date_idx').on(t.projectId, t.committedAt)],
)

export const projectSync = pgTable('project_sync', {
  projectId: projectRef().primaryKey(),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull(), // последняя попытка
  etag: text('etag'),
  error: text('error'),
  defaultBranch: text('default_branch'),
  openIssues: integer('open_issues'),
  openPulls: integer('open_pulls'),
})

// Музыка. Файл лежит в private/music/<id>/audio, обложка в private/music/<id>/cover.webp.
// pending: адрес для загрузки выдан, файл ещё не проверен; старше суток убирает daily cron.
export const trackStatus = pgEnum('track_status', ['pending', 'ready'])
export const trackSource = pgEnum('track_source', ['web', 'bot'])

export const tracks = pgTable(
  'tracks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    artist: text('artist').notNull().default(''),
    album: text('album').notNull().default(''),
    duration: real('duration').notNull().default(0), // секунды
    size: integer('size').notNull(),
    mime: text('mime').notNull(),
    cover: boolean('cover').notNull().default(false),
    wave: bytea('wave'), // формат src/lib/music/wave.ts
    tgFileId: text('tg_file_id'),
    tgUniqueId: text('tg_unique_id').unique(),
    status: trackStatus('status').notNull().default('pending'),
    source: trackSource('source').notNull().default('web'),
    ...timestamps,
  },
  (t) => [check('tracks_size_check', sql`${t.size} between 1 and 104857600`)],
)

export const playlists = pgTable('playlists', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
  ...timestamps,
})

export const playlistTracks = pgTable(
  'playlist_tracks',
  {
    playlistId: uuid('playlist_id').notNull().references(() => playlists.id, { onDelete: 'cascade' }),
    trackId: uuid('track_id').notNull().references(() => tracks.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.playlistId, t.trackId] }), index('playlist_tracks_track_idx').on(t.trackId)],
)

// Заявки с формы на главной. Персональные данные: имя, контакт, задача; IP здесь нет. Хранятся, пока владелец не удалит.
export const leadKind = pgEnum('lead_kind', LEAD_KINDS)
export const leadStatus = pgEnum('lead_status', LEAD_STATUSES)

export const leads = pgTable(
  'leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: leadKind('kind').notNull(),
    name: text('name').notNull(),
    contact: text('contact').notNull(),
    task: text('task').notNull().default(''),
    locale: text('locale').$type<'ru' | 'en'>().notNull(),
    consentAt: timestamp('consent_at', { withTimezone: true }).notNull(),
    consentVersion: text('consent_version').notNull(), // CONSENT_VERSION в src/server/leads-intake.ts
    status: leadStatus('status').notNull().default('new'),
    createdAt: timestamps.createdAt,
  },
  (t) => [check('leads_locale_check', sql`${t.locale} in ('ru', 'en')`), index('leads_created_idx').on(t.createdAt)],
)

// Счётчики лимита формы: key — HMAC адреса с секретом (или 'all'), строка живёт до reset_at (час).
export const leadHits = pgTable('lead_hits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(1),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
})
