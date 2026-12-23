import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { almatyDay } from '@/lib/dashboard/clicks'
import { getDb, getPool } from '@/server/db/client'
import { notifications, pages, projectCommits, projects, projectStages, projectSync } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'

const CRON = 'cron-secret-for-tests'
const TOKEN = 'ghp_integrationSecret42'
process.env.CRON_SECRET = CRON
process.env.GITHUB_TOKEN = TOKEN

const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1' } }
  },
}))

// GitHub подменён целиком: к сети тесты не ходят.
type ApiCommit = { sha: string; message: string; date: string }
const gh = {
  repos: {} as Record<string, { commits: ApiCommit[]; status?: number; etag?: string }>,
  calls: [] as { url: URL; headers: Headers }[],
  statsStatus: 200,
  gate: null as null | Promise<void>,
}
vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
  const url = new URL(input)
  const headers = new Headers(init.headers)
  gh.calls.push({ url, headers })
  await gh.gate
  const [, , owner, name, what, ref] = url.pathname.split('/')
  const repo = gh.repos[`${owner}/${name}`]
  if (!repo) return new Response('{}', { status: 404 })
  if (repo.status) return new Response('{}', { status: repo.status })
  if (!what) return Response.json({ default_branch: 'main', open_issues_count: 3 })
  if (what === 'pulls') return Response.json([{}])
  const shape = (c: ApiCommit) => ({ sha: c.sha, commit: { message: c.message, author: { name: 'Octo' }, committer: { date: c.date } }, author: { login: 'octo' } })
  if (ref) {
    if (gh.statsStatus !== 200) return new Response('{}', { status: gh.statsStatus, headers: { 'x-ratelimit-remaining': '0' } })
    return Response.json({ stats: { additions: 4, deletions: 1 } })
  }
  if (repo.etag && headers.get('if-none-match') === repo.etag) return new Response(null, { status: 304 })
  const since = url.searchParams.get('since')
  return Response.json(
    repo.commits.filter((c) => !since || c.date >= since).map(shape),
    { headers: repo.etag ? { etag: repo.etag } : {} },
  )
})

const actions = await import('@/server/projects')
const cronRoute = await import('@/app/api/cron/daily/route')

const db = getDb()
const clean = async () => {
  await db.delete(projects)
  await db.delete(pages)
  await db.delete(notifications)
}
afterAll(async () => {
  await clean() // cron из других файлов не должен найти наши репозитории
  await getPool().end()
})
beforeEach(async () => {
  guard.fail = null
  Object.assign(gh, { repos: {}, calls: [], statsStatus: 200, gate: null })
  await clean()
})

const UNKNOWN = '00000000-0000-4000-8000-000000000000'
const sha = (n: number) => n.toString(16).padStart(40, '0')
const ago = (days: number) => new Date(Math.floor(Date.now() / 1000) * 1000 - days * 86_400_000).toISOString().replace('.000Z', 'Z')
const commit = (n: number, days: number, message = `feat: ${n}`): ApiCommit => ({ sha: sha(n), message, date: ago(days) })
const input = (over: Record<string, unknown> = {}) => ({
  name: 'Сайт',
  description: 'описание',
  status: 'active',
  repo: 'me/site',
  color: 'blue',
  startedAt: '2026-01-01',
  dueAt: null,
  ...over,
})
async function make(over: Record<string, unknown> = {}) {
  const r = await actions.createProject(input(over))
  if (!r.ok) throw new Error(r.error)
  return r.project
}
async function stage(projectId: string, title: string) {
  const r = await actions.addStage(projectId, { title })
  if (!r.ok) throw new Error(r.error)
  return r.stage
}
const stored = (projectId: string) => db.select().from(projectCommits).where(eq(projectCommits.projectId, projectId))
const syncRow = async (projectId: string) => (await db.select().from(projectSync).where(eq(projectSync.projectId, projectId)))[0]
const commitsCalls = () => gh.calls.filter((c) => c.url.pathname.endsWith('/commits'))
const detailCalls = () => gh.calls.filter((c) => /\/commits\/[0-9a-f]+$/.test(c.url.pathname))

describe('проекты: создать, изменить, удалить, порядок', () => {
  it('создаёт в конце списка, пустой repo = null', async () => {
    const a = await make()
    const b = await make({ name: '  Бот  ', repo: '' })
    expect(a).toMatchObject({ name: 'Сайт', repo: 'me/site', status: 'active', color: 'blue', startedAt: '2026-01-01', dueAt: null, position: 0 })
    expect(b).toMatchObject({ name: 'Бот', repo: null, position: 1 })
    expect((await actions.listProjects()).map((p) => p.id)).toEqual([a.id, b.id])
  })

  it('неверный ввод возвращается значением и ничего не пишет', async () => {
    for (const bad of [
      { name: '' },
      { name: 'x'.repeat(121) },
      { repo: '../x' },
      { repo: 'me/..' },
      { repo: 'https://github.com/me/site' },
      { color: '#fff' },
      { status: 'nope' },
      { startedAt: '2026-13-01' },
      { startedAt: '2026-05-01', dueAt: '2026-04-01' },
    ]) {
      expect(await actions.createProject(input(bad)), JSON.stringify(bad)).toMatchObject({ ok: false, error: expect.any(String) })
    }
    expect(await db.select().from(projects)).toEqual([])
  })

  it('updateProject меняет поля; смена repo удаляет коммиты и состояние, прочая правка их хранит', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1)] }
    const a = await make()
    await actions.syncProject(a.id)
    await actions.updateProject(a.id, input({ name: 'Новое', status: 'done' }))
    expect(await stored(a.id)).toHaveLength(1)
    const r = await actions.updateProject(a.id, input({ repo: 'me/other' }))
    expect(r).toMatchObject({ ok: true, project: { repo: 'me/other' } })
    expect(await stored(a.id)).toEqual([])
    expect(await syncRow(a.id)).toBeUndefined()
    expect(await actions.updateProject(UNKNOWN, input())).toMatchObject({ ok: false })
  })

  it('reorderProjects принимает только полный список', async () => {
    const [a, b] = [await make(), await make()]
    expect(await actions.reorderProjects([b.id, a.id])).toEqual({ ok: true })
    expect((await actions.listProjects()).map((p) => p.id)).toEqual([b.id, a.id])
    for (const bad of [[a.id], [a.id, a.id], [a.id, UNKNOWN], ['x']]) expect(await actions.reorderProjects(bad)).toMatchObject({ ok: false })
    expect((await actions.listProjects()).map((p) => p.id)).toEqual([b.id, a.id])
  })

  it('deleteProject уносит этапы, коммиты и состояние', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1)] }
    const a = await make()
    await stage(a.id, 'раз')
    await actions.syncProject(a.id)
    await actions.deleteProject(a.id)
    for (const t of [projects, projectStages, projectCommits, projectSync]) expect(await db.select().from(t)).toEqual([])
    expect(await actions.getProject(a.id)).toBeNull()
    expect(await actions.getProject('не uuid')).toBeNull()
  })
})

describe('этапы', () => {
  it('добавить, переименовать, статус с doneAt, порядок, удалить', async () => {
    const p = await make()
    const [a, b] = [await stage(p.id, 'макет'), await stage(p.id, 'код')]
    expect(a).toMatchObject({ status: 'todo', position: 0, doneAt: null })
    expect(await actions.updateStage(a.id, { title: 'дизайн' })).toMatchObject({ ok: true, stage: { title: 'дизайн' } })

    const done = await actions.setStageStatus(a.id, 'done')
    if (!done.ok) throw new Error(done.error)
    expect(done.stage.doneAt).toBeInstanceOf(Date)
    // Повторное «сделано» не сдвигает дату, возврат в работу её убирает.
    const again = await actions.setStageStatus(a.id, 'done')
    expect(again).toMatchObject({ ok: true, stage: { doneAt: done.stage.doneAt } })
    expect(await actions.setStageStatus(a.id, 'doing')).toMatchObject({ ok: true, stage: { doneAt: null } })

    expect(await actions.reorderStages(p.id, [b.id, a.id])).toEqual({ ok: true })
    expect((await actions.getProject(p.id))!.stages.map((s) => s.id)).toEqual([b.id, a.id])
    expect(await actions.reorderStages(p.id, [a.id])).toMatchObject({ ok: false })
    await actions.deleteStage(b.id)
    expect((await actions.getProject(p.id))!.stages.map((s) => s.id)).toEqual([a.id])
  })

  it('неверный ввод и чужие id', async () => {
    const p = await make()
    const a = await stage(p.id, 'x')
    expect(await actions.addStage(p.id, { title: ' ' })).toMatchObject({ ok: false })
    expect(await actions.addStage(UNKNOWN, { title: 'y' })).toMatchObject({ ok: false })
    expect(await actions.setStageStatus(a.id, 'ready')).toMatchObject({ ok: false })
    expect(await actions.updateStage(UNKNOWN, { title: 'y' })).toMatchObject({ ok: false })
    const other = await make()
    expect(await actions.reorderStages(other.id, [a.id])).toMatchObject({ ok: false })
  })

  it('список отдаёт прогресс, текущий этап, последний коммит и активность за 30 дней', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 0, 'fix: свежий'), commit(2, 0), commit(3, 45)] }
    const p = await make()
    const [a, b, c] = [await stage(p.id, 'раз'), await stage(p.id, 'два'), await stage(p.id, 'три')]
    await actions.setStageStatus(a.id, 'done')
    let [item] = await actions.listProjects()
    expect(item).toMatchObject({ stagesDone: 1, stagesTotal: 3, currentStage: 'два', lastCommit: null, sync: null })
    await actions.setStageStatus(c.id, 'doing')
    await actions.syncProject(p.id)
    ;[item] = await actions.listProjects()
    expect(item.currentStage).toBe('три')
    expect(item.lastCommit).toMatchObject({ sha: expect.any(String), committedAt: expect.any(Date) })
    expect(item.activity).toHaveLength(30)
    expect(item.activity.at(-1)).toBe(2)
    expect(item.activity.reduce((x, y) => x + y)).toBe(2)
    expect(item.sync).toMatchObject({ error: null, defaultBranch: 'main', openIssues: 2, openPulls: 1 })
    expect(b.title).toBe('два')
  })
})

describe('syncProject', () => {
  it('первый раз берёт всё, дальше с запасом в сутки; повтор не дублирует и не теряет строки', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 2), commit(2, 10)] }
    const p = await make()
    expect(await actions.syncProject(p.id)).toEqual({ ok: true, added: 2 })
    expect(commitsCalls()[0].url.searchParams.has('since')).toBe(false)
    expect(commitsCalls()[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`)
    expect((await stored(p.id)).map((c) => [c.sha, c.additions, c.deletions, c.login]).sort()).toEqual([
      [sha(1), 4, 1, 'octo'],
      [sha(2), 4, 1, 'octo'],
    ])

    gh.calls = []
    gh.repos['me/site'].commits.unshift(commit(3, 0))
    expect(await actions.syncProject(p.id)).toEqual({ ok: true, added: 1 })
    const since = new Date(commitsCalls()[0].url.searchParams.get('since')!)
    expect(since.getTime()).toBe(new Date(gh.repos['me/site'].commits[1].date).getTime() - 86_400_000)
    expect(detailCalls()).toHaveLength(1)
    expect(await stored(p.id)).toHaveLength(3)
    expect((await stored(p.id)).every((c) => c.additions === 4)).toBe(true)
  })

  it('строки подтягиваются не больше чем для 30 новых коммитов', async () => {
    gh.repos['me/site'] = { commits: Array.from({ length: 35 }, (_, i) => commit(i + 1, i / 100)) }
    const p = await make()
    expect(await actions.syncProject(p.id)).toEqual({ ok: true, added: 35 })
    expect(detailCalls()).toHaveLength(30)
    expect((await stored(p.id)).filter((c) => c.additions === null)).toHaveLength(5)
  })

  it('лимит на подробностях не отменяет коммиты и не делает синхронизацию ошибкой', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1), commit(2, 2)] }
    gh.statsStatus = 403
    const p = await make()
    expect(await actions.syncProject(p.id)).toEqual({ ok: true, added: 2 })
    expect(detailCalls()).toHaveLength(1)
    expect((await syncRow(p.id)).error).toBeNull()
  })

  it('ETag: на 304 ничего не меняется, ETag сохраняется', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1)], etag: 'W/"v1"' }
    const p = await make()
    await actions.syncProject(p.id)
    gh.calls = []
    expect(await actions.syncProject(p.id)).toEqual({ ok: true, added: 0 })
    expect(commitsCalls()[0].headers.get('if-none-match')).toBe('W/"v1"')
    expect(await syncRow(p.id)).toMatchObject({ etag: 'W/"v1"', error: null })
    expect(await stored(p.id)).toHaveLength(1)
  })

  it('ошибка сохраняется текстом без токена, прежние данные целы, успех её стирает', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1)] }
    const p = await make()
    await actions.syncProject(p.id)
    const before = await syncRow(p.id)
    gh.repos['me/site'].status = 401
    const r = await actions.syncProject(p.id)
    expect(r).toEqual({ ok: false, error: expect.stringContaining('GITHUB_TOKEN') })
    const row = await syncRow(p.id)
    expect(row).toMatchObject({ error: (r as { error: string }).error, defaultBranch: 'main', openPulls: 1 })
    expect(row.syncedAt!.getTime()).toBeGreaterThan(before.syncedAt!.getTime())
    expect(JSON.stringify(row)).not.toContain(TOKEN)
    expect(await stored(p.id)).toHaveLength(1)
    delete gh.repos['me/site'].status
    expect(await actions.syncProject(p.id)).toMatchObject({ ok: true })
    expect((await syncRow(p.id)).error).toBeNull()
  })

  it('без репозитория и с неизвестным id — ошибка без запросов', async () => {
    const p = await make({ repo: null })
    expect(await actions.syncProject(p.id)).toMatchObject({ ok: false })
    expect(await actions.syncProject(UNKNOWN)).toMatchObject({ ok: false })
    expect(await actions.syncProject('x')).toMatchObject({ ok: false })
    expect(gh.calls).toEqual([])
  })

  it('двойной запуск одного проекта исключён', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1)] }
    const p = await make()
    let open!: () => void
    gh.gate = new Promise<void>((r) => (open = r))
    const first = actions.syncProject(p.id)
    await vi.waitFor(() => expect(gh.calls.length).toBeGreaterThan(0))
    expect(await actions.syncProject(p.id)).toEqual({ ok: false, error: 'Синхронизация уже идёт.' })
    open()
    expect(await first).toEqual({ ok: true, added: 1 })
  })

  it('репозиторий сменили во время синхронизации: старые коммиты не записываются', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1)] }
    const p = await make()
    let open!: () => void
    gh.gate = new Promise<void>((r) => (open = r))
    const running = actions.syncProject(p.id)
    await vi.waitFor(() => expect(gh.calls.length).toBeGreaterThan(0))
    await actions.updateProject(p.id, input({ repo: 'me/other' }))
    open()
    expect(await running).toMatchObject({ ok: false })
    expect(await stored(p.id)).toEqual([])
    expect(await syncRow(p.id)).toBeUndefined()
  })
})

describe('отчёт', () => {
  async function seeded() {
    gh.repos['me/site'] = { commits: [commit(1, 0, 'feat: а'), commit(2, 2, 'fix: б'), commit(3, 10), commit(4, 200)] }
    const p = await make()
    const s = await stage(p.id, 'релиз')
    await actions.setStageStatus(s.id, 'done')
    await actions.syncProject(p.id)
    return p
  }

  it('getProjectReport: период, сравнение и год для карты активности', async () => {
    const p = await seeded()
    const r = await actions.getProjectReport(p.id, { days: 7 })
    if (!r.ok) throw new Error(r.error)
    expect(r.name).toBe('Сайт')
    expect(r.report).toMatchObject({ total: 2, previousTotal: 1, closedStages: [{ title: 'релиз' }] })
    expect(r.heatmap.days).toHaveLength(365)
    expect(r.heatmap.days.at(-1)).toBe(almatyDay(new Date()))
    expect(r.heatmap.counts.reduce((a, b) => a + b)).toBe(4)

    const old = almatyDay(new Date(ago(200)))
    expect(await actions.getProjectReport(p.id, { from: old, to: old })).toMatchObject({ ok: true, report: { total: 1 } })
  })

  it('неверный период и чужой id', async () => {
    const p = await seeded()
    for (const bad of [{ days: 8 }, { from: '2026-02-01', to: '2026-01-01' }, { from: '2024-01-01', to: '2026-01-01' }, { from: 'x', to: 'y' }, null])
      expect(await actions.getProjectReport(p.id, bad), JSON.stringify(bad)).toMatchObject({ ok: false })
    expect(await actions.getProjectReport(UNKNOWN, { days: 7 })).toMatchObject({ ok: false })
  })

  it('saveProjectReport создаёт страницу базы знаний с текстом отчёта', async () => {
    const p = await seeded()
    const r = await actions.saveProjectReport(p.id, { days: 30 })
    if (!r.ok) throw new Error(r.error)
    const [page] = await db.select().from(pages).where(eq(pages.id, r.pageId))
    expect(page).toMatchObject({ kind: 'page', parentId: null, title: expect.stringContaining('Отчёт: Сайт') })
    expect(page.plain).toContain('Коммитов: 3')
    expect(page.content[0]).toMatchObject({ type: 'heading' })
  })
})

describe('без входа ни одно действие не работает', () => {
  it('OwnerError(401), ни одной записи и ни одного запроса', async () => {
    const p = await make()
    const s = await stage(p.id, 'x')
    guard.fail = 401
    const calls = [
      () => actions.listProjects(),
      () => actions.getProject(p.id),
      () => actions.createProject(input()),
      () => actions.updateProject(p.id, input({ name: 'y' })),
      () => actions.deleteProject(p.id),
      () => actions.reorderProjects([p.id]),
      () => actions.addStage(p.id, { title: 'y' }),
      () => actions.updateStage(s.id, { title: 'y' }),
      () => actions.setStageStatus(s.id, 'done'),
      () => actions.deleteStage(s.id),
      () => actions.reorderStages(p.id, [s.id]),
      () => actions.syncProject(p.id),
      () => actions.getProjectReport(p.id, { days: 7 }),
      () => actions.saveProjectReport(p.id, { days: 7 }),
    ]
    for (const call of calls) await expect(call()).rejects.toBeInstanceOf(OwnerError)
    expect(gh.calls).toEqual([])
    guard.fail = null
    expect(await actions.getProject(p.id)).toMatchObject({ project: { name: 'Сайт' }, stages: [{ title: 'x', status: 'todo' }] })
  })
})

describe('cron синхронизирует проекты', () => {
  const run = () => cronRoute.GET(new Request('http://localhost/api/cron/daily', { headers: { authorization: `Bearer ${CRON}` } }))

  it('все с репозиторием; сбой одного не мешает остальным и отчёту', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1)] }
    const broken = await make({ repo: 'me/missing' })
    const good = await make()
    await make({ repo: null })
    const res = await run()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, synced: 1, failed: 1, skipped: 0 })
    expect(await stored(good.id)).toHaveLength(1)
    expect((await syncRow(broken.id)).error).toMatch(/не найден/)
    expect(await db.select().from(notifications)).toHaveLength(1)
  })

  it('неожиданное исключение в одном проекте не роняет cron', async () => {
    gh.repos['me/site'] = { commits: [commit(1, 1)] }
    // Дата вне диапазона Postgres timestamptz: ошибка уже в БД, а не от GitHub.
    gh.repos['me/bad'] = { commits: [{ sha: sha(9), message: 'x', date: '0000-01-01T00:00:00Z' }] }
    await make({ repo: 'me/bad' })
    const good = await make()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const res = await run()
      expect(await res.json()).toMatchObject({ ok: true, synced: 1, failed: 1 })
      expect(log).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN)
    } finally {
      log.mockRestore()
    }
    expect(await stored(good.id)).toHaveLength(1)
  })
})
