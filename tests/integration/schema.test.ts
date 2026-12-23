import { afterAll, describe, expect, it } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { documents } from '@/server/db/schema'
import { migrateDatabase, TEST_DATABASE_URL } from '../setup/db'

const db = getDb()
const pool = getPool()

// Поддельные документы не должны доставаться следующим файлам (список документов их не расшифрует): порядок файлов не фиксирован.
afterAll(async () => {
  await db.delete(documents)
  await pool.end()
})

const doc = {
  category: 'resume' as const,
  nameEnc: Buffer.from([1, 2, 3]),
  nameIv: Buffer.alloc(12, 7),
  mime: 'application/pdf',
  size: 1024,
  storageKey: 'documents/abc',
  dekWrapped: Buffer.alloc(48, 1),
  dekIv: Buffer.alloc(12, 2),
  iv: Buffer.alloc(12, 3),
  tag: Buffer.alloc(16, 4),
}

describe('миграции на пустой БД', () => {
  it('создают все таблицы приложения и Better Auth', async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
    )
    expect(rows.map((r) => r.table_name)).toEqual([
      'account',
      'auth_guard',
      'bot_status',
      'dashboard_layout',
      'documents',
      'email_change',
      'lead_hits',
      'leads',
      'notifications',
      'order_clicks',
      'page_tags',
      'pages',
      'playlist_tracks',
      'playlists',
      'processed_updates',
      'project_commits',
      'project_stages',
      'project_sync',
      'projects',
      'rate_limit',
      'session',
      'site_settings',
      'tags',
      'tracks',
      'two_factor',
      'user',
      'vault',
      'vault_history',
      'vault_items',
      'verification',
      'works',
    ])
  })

  it('повторный запуск миграций ничего не ломает', async () => {
    await expect(migrateDatabase(TEST_DATABASE_URL)).resolves.toBeUndefined()
  })
})

describe('documents', () => {
  it('сохраняет bytea как Buffer без искажений, show_on_site по умолчанию false', async () => {
    const [row] = await db.insert(documents).values(doc).returning()
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(row.nameEnc).toEqual(doc.nameEnc)
    expect(row.tag).toEqual(doc.tag)
    expect(row.showOnSite).toBe(false)
    expect(row.locale).toBeNull()
    expect(row.createdAt).toBeInstanceOf(Date)
  })

  it('не принимает категорию вне списка', async () => {
    await expect(
      db.insert(documents).values({ ...doc, storageKey: 'documents/x', category: 'passport' as never }),
    ).rejects.toMatchObject({
      cause: { code: '22P02', message: expect.stringContaining('document_category') },
    })
  })

  it('не принимает размер больше 4 МБ', async () => {
    await expect(
      db.insert(documents).values({ ...doc, storageKey: 'documents/big', size: 4 * 1024 * 1024 + 1 }),
    ).rejects.toMatchObject({ cause: { constraint: 'documents_size_check' } })
  })
})
