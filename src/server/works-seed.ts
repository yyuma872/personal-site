import { SEED_WORKS } from '../content/works-seed.ts'

// Перенос заглушек 2a в БД. Только SQL через переданный клиент: запускается и из scripts/seed-works.ts (node), и из тестов.
// По умолчанию существующие работы не трогаем (правки владельца важнее заглушек); overwrite возвращает заглушки.
// Заглушки добавляются один раз на базу: отметка в site_settings. Иначе каждая выкладка возвращала бы удалённые владельцем работы.
type Db = { query(sql: string, params: unknown[]): Promise<{ rows: unknown[] }> }
const SEEDED_KEY = 'works_seeded'

export async function seedWorks(db: Db, { overwrite = false } = {}): Promise<void> {
  if (!overwrite) {
    const { rows } = await db.query('select 1 from site_settings where key = $1 union all (select 1 from works limit 1)', [SEEDED_KEY])
    if (rows.length) return markSeeded(db)
  }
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
  await markSeeded(db)
}

async function markSeeded(db: Db): Promise<void> {
  await db.query(`insert into site_settings (key, value) values ($1, 'true'::jsonb) on conflict (key) do nothing`, [SEEDED_KEY])
}
