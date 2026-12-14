import { SEED_WORKS } from '../content/works-seed.ts'

// Перенос заглушек 2a в БД. Только SQL через переданный клиент: запускается и из scripts/seed-works.ts (node), и из тестов.
// По умолчанию существующие работы не трогаем (правки владельца важнее заглушек); overwrite возвращает заглушки.
type Db = { query(sql: string, params: unknown[]): Promise<unknown> }

export async function seedWorks(db: Db, { overwrite = false } = {}): Promise<void> {
  const onConflict = overwrite
    ? `on conflict (id) do update set type = excluded.type, title = excluded.title, summary = excluded.summary, cover = excluded.cover,
       year = excluded.year, stack = excluded.stack, link = excluded.link, show_on_site = excluded.show_on_site, position = excluded.position, updated_at = now()`
    : 'on conflict (id) do nothing'
  for (const [position, w] of SEED_WORKS.entries()) {
    await db.query(
      `insert into works (id, type, title, summary, cover, year, stack, link, show_on_site, position)
       values ($1, $2::work_type, $3::jsonb, $4::jsonb, $5, $6, $7::text[], $8, $9, $10) ${onConflict}`,
      [w.id, w.type, JSON.stringify(w.title), JSON.stringify(w.summary), w.cover, w.year, w.stack, w.link ?? null, w.showOnSite, position],
    )
  }
}
