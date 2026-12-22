import 'server-only'
import { and, eq, inArray, max, sql } from 'drizzle-orm'
import { getEnv } from '@/env'
import { getDb } from './db/client'
import { projectCommits, projects, projectSync } from './db/schema'
import { fetchCommits, fetchCommitStats, fetchRepoInfo, GithubError, type FetchedCommit } from './github'

// Синхронизация проекта с GitHub. Не 'use server': прав здесь не проверяют, вызывают только action владельца и cron.
const OVERLAP_MS = 86_400_000
const MAX_DETAILED = 30
const DETAILS_BUDGET_MS = 20_000
const BATCH = 500

export type SyncResult = { ok: true; added: number } | { ok: false; error: string }
const fail = (error: string): SyncResult => ({ ok: false, error })
const CHANGED = 'Проект изменился во время синхронизации, запустите ещё раз.'

type Row = FetchedCommit & { additions: number | null; deletions: number | null }

// Подробности необязательны: лимит или сбой оставляют строки пустыми, коммиты всё равно сохраняются.
async function addStats(repo: string, rows: Row[], token: string | undefined, deadline: number) {
  for (const row of rows.slice(0, MAX_DETAILED)) {
    if (Date.now() > deadline) return
    try {
      const stats = await fetchCommitStats(repo, row.sha, { token })
      row.additions = stats?.additions ?? null
      row.deletions = stats?.deletions ?? null
    } catch (e) {
      if (e instanceof GithubError) return
      throw e
    }
  }
}

export async function syncRepo(projectId: string): Promise<SyncResult> {
  const token = getEnv().GITHUB_TOKEN
  return getDb().transaction(async (tx) => {
    // Замок до конца транзакции: переживает пул в режиме транзакций (Neon), в отличие от замка сессии.
    const lock = await tx.execute<{ ok: boolean }>(sql`select pg_try_advisory_xact_lock(hashtext('project_sync'), hashtext(${projectId})) as ok`)
    if (!lock.rows[0].ok) return fail('Синхронизация уже идёт.')
    const [project] = await tx.select({ repo: projects.repo }).from(projects).where(eq(projects.id, projectId))
    if (!project) return fail('Проект не найден.')
    const repo = project.repo
    if (!repo) return fail('У проекта не указан репозиторий.')
    const [state] = await tx.select().from(projectSync).where(eq(projectSync.projectId, projectId))
    const [{ last }] = await tx.select({ last: max(projectCommits.committedAt) }).from(projectCommits).where(eq(projectCommits.projectId, projectId))
    // Дата коммита из будущего (сбитые часы) не должна остановить синхронизацию.
    const since = last ? new Date(Math.min(last.getTime(), Date.now()) - OVERLAP_MS) : null
    const deadline = Date.now() + DETAILS_BUDGET_MS

    let data
    try {
      const info = await fetchRepoInfo(repo, { token })
      const list = await fetchCommits(repo, { token, since, etag: state?.etag })
      // Сначала все страницы, потом запись: оборванная загрузка не оставит дыру между старыми и новыми.
      const rows: Row[] = list.notModified ? [] : list.commits.map((c) => ({ ...c, additions: null, deletions: null }))
      const known = new Set<string>()
      for (let i = 0; i < rows.length; i += BATCH) {
        const shas = rows.slice(i, i + BATCH).map((r) => r.sha)
        const found = await tx
          .select({ sha: projectCommits.sha })
          .from(projectCommits)
          .where(and(eq(projectCommits.projectId, projectId), inArray(projectCommits.sha, shas)))
        for (const f of found) known.add(f.sha)
      }
      // Новые страницы могут сдвинуться, пока идёт листание: один sha дважды в одном INSERT Postgres не примет.
      const unique = [...new Map(rows.map((r) => [r.sha, r])).values()]
      const fresh = unique.filter((r) => !known.has(r.sha))
      await addStats(repo, fresh, token, deadline)
      data = { info, rows: unique, added: fresh.length, etag: list.notModified ? (state?.etag ?? null) : list.etag }
    } catch (e) {
      if (!(e instanceof GithubError)) throw e
      data = { error: e.message }
    }

    // Пока ходили в GitHub, проект могли удалить или сменить repo: строка блокируется до конца записи.
    const [now] = await tx.select({ repo: projects.repo }).from(projects).where(eq(projects.id, projectId)).for('share')
    if (now?.repo !== repo) return fail(CHANGED)

    const set =
      'error' in data
        ? { syncedAt: new Date(), error: data.error }
        : { syncedAt: new Date(), error: null, etag: data.etag, ...data.info }
    await tx.insert(projectSync).values({ projectId, ...set }).onConflictDoUpdate({ target: projectSync.projectId, set })
    if ('error' in data) return fail(data.error!)

    for (let i = 0; i < data.rows.length; i += BATCH) {
      await tx
        .insert(projectCommits)
        .values(data.rows.slice(i, i + BATCH).map((r) => ({ projectId, ...r })))
        // Строки кода есть только у новых: у прежних их не затираем.
        .onConflictDoUpdate({
          target: [projectCommits.projectId, projectCommits.sha],
          set: { author: sql`excluded.author`, login: sql`excluded.login`, message: sql`excluded.message`, committedAt: sql`excluded.committed_at`, url: sql`excluded.url` },
        })
    }
    return { ok: true, added: data.added }
  })
}

// Для cron: по очереди, давно не обновлявшиеся первыми. Что не уложилось в бюджет времени, уйдёт на следующий запуск.
export async function syncAllProjects(budgetMs: number): Promise<{ synced: number; failed: number; skipped: number }> {
  const rows = await getDb()
    .select({ id: projects.id })
    .from(projects)
    .leftJoin(projectSync, eq(projectSync.projectId, projects.id))
    .where(sql`${projects.repo} is not null`)
    .orderBy(sql`${projectSync.syncedAt} asc nulls first`, projects.position)
  const started = Date.now()
  const out = { synced: 0, failed: 0, skipped: 0 }
  for (const { id } of rows) {
    if (Date.now() - started > budgetMs) {
      out.skipped++
      continue
    }
    try {
      if ((await syncRepo(id)).ok) out.synced++
      else out.failed++
    } catch (e) {
      // Текст исключения БД содержит значения запроса: в лог только код.
      console.error(`projects: синхронизация ${id} не удалась`, (e as { cause?: { code?: string } }).cause?.code ?? (e as Error).name)
      out.failed++
    }
  }
  return out
}
