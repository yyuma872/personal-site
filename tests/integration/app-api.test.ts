import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, getPool } from '@/server/db/client'
import { leads, pages, projects, projectStages } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'
import { appLimiter } from '@/server/app-route'

// Охрана подменена, как в documents.test.ts: сама requireOwner проверена отдельно.
const guard = vi.hoisted(() => ({ fail: null as null | 401 | 403 }))
vi.mock('@/server/guard', async (orig) => ({
  ...(await orig<typeof import('@/server/guard')>()),
  requireOwner: async () => {
    if (guard.fail) throw new OwnerError(guard.fail)
    return { user: { id: 'owner-1' } }
  },
}))

const R = {
  home: await import('@/app/api/app/home/route'),
  leads: await import('@/app/api/app/leads/route'),
  lead: await import('@/app/api/app/leads/[id]/route'),
  doc: await import('@/app/api/app/documents/[id]/route'),
  kb: await import('@/app/api/app/kb/route'),
  notes: await import('@/app/api/app/notes/route'),
  projects: await import('@/app/api/app/projects/route'),
  project: await import('@/app/api/app/projects/[id]/route'),
  stage: await import('@/app/api/app/stages/[id]/route'),
  music: await import('@/app/api/app/music/route'),
  state: await import('@/app/api/app/state/route'),
}

const db = getDb()
const NO_ID = '00000000-0000-4000-8000-000000000000'
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const req = (method = 'GET', body?: unknown, own = true, qs = '') =>
  new Request(`http://localhost:3000/api/app/x${qs}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { host: 'localhost:3000', ...(own ? { origin: 'http://localhost:3000' } : { origin: 'https://evil.example' }) },
  })

afterAll(() => getPool().end())
beforeEach(async () => {
  guard.fail = null
  appLimiter.reset()
  await db.delete(leads)
  await db.delete(projects)
  await db.delete(pages)
})

const addLead = async (name: string, status: 'new' | 'closed' = 'new') =>
  (await db.insert(leads).values({ kind: 'site', name, contact: '@x', task: 'задача', locale: 'ru', status, consentAt: new Date(), consentVersion: 'v' }).returning())[0].id

const all: [string, () => Promise<Response>][] = [
  ['home', () => R.home.GET(req())],
  ['leads', () => R.leads.GET(req())],
  ['leads DELETE', () => R.leads.DELETE(req('DELETE'))],
  ['lead PATCH', () => R.lead.PATCH(req('PATCH', { status: 'closed' }), ctx(NO_ID))],
  ['lead DELETE', () => R.lead.DELETE(req('DELETE'), ctx(NO_ID))],
  ['doc PATCH', () => R.doc.PATCH(req('PATCH', { name: 'x' }), ctx(NO_ID))],
  ['doc DELETE', () => R.doc.DELETE(req('DELETE'), ctx(NO_ID))],
  ['kb', () => R.kb.GET(req())],
  ['notes', () => R.notes.POST(req('POST', { text: 'x' }))],
  ['projects', () => R.projects.GET(req())],
  ['project', () => R.project.GET(req(), ctx(NO_ID))],
  ['stage', () => R.stage.PATCH(req('PATCH', { status: 'done' }), ctx(NO_ID))],
  ['music', () => R.music.GET(req())],
  ['state', () => R.state.GET(req())],
]

describe('доступ', () => {
  it.each(all)('%s: без входа 401, без второго фактора 403', async (_n, call) => {
    guard.fail = 401
    expect((await call()).status).toBe(401)
    guard.fail = 403
    expect((await call()).status).toBe(403)
  })

  it('запись с чужого адреса не выполняется', async () => {
    const id = await addLead('Айгерим', 'closed')
    for (const res of [
      await R.leads.DELETE(req('DELETE', undefined, false)),
      await R.lead.DELETE(req('DELETE', undefined, false), ctx(id)),
      await R.lead.PATCH(req('PATCH', { status: 'new' }, false), ctx(id)),
      await R.notes.POST(req('POST', { text: 'x' }, false)),
      await R.doc.DELETE(req('DELETE', undefined, false), ctx(NO_ID)),
      await R.stage.PATCH(req('PATCH', { status: 'done' }, false), ctx(NO_ID)),
    ]) expect(res.status).toBe(403)
    expect(await db.select().from(leads)).toHaveLength(1)
    expect(await db.select().from(pages)).toHaveLength(0)
  })
})

describe('частота запросов', () => {
  it('после 120 запросов за минуту отвечает 429 ещё до проверки входа', async () => {
    guard.fail = 401
    const codes: number[] = []
    for (let i = 0; i < 121; i++) codes.push((await R.leads.GET(req())).status)
    expect(codes.slice(0, 120).every((c) => c === 401)).toBe(true)
    const res = await R.state.GET(req())
    expect([codes[120], res.status, res.headers.get('retry-after')]).toEqual([429, 429, '60'])
  })
})

describe('данные', () => {
  it('заявки: список, смена статуса, удаление закрытых', async () => {
    const a = await addLead('Айгерим')
    await addLead('Старая', 'closed')
    expect((await (await R.leads.GET(req())).json()).leads).toHaveLength(2)
    expect((await (await R.home.GET(req())).json()).newLeads).toBe(1)
    expect((await R.lead.PATCH(req('PATCH', { status: 'in_progress' }), ctx(a))).status).toBe(200)
    expect((await R.lead.PATCH(req('PATCH', { status: 'нет' }), ctx(a))).status).toBe(400)
    expect((await R.lead.PATCH(req('PATCH', { status: 'closed' }), ctx(NO_ID))).status).toBe(404)
    await R.leads.DELETE(req('DELETE'))
    expect((await db.select().from(leads)).map((l) => [l.id, l.status])).toEqual([[a, 'in_progress']])
    expect((await R.lead.DELETE(req('DELETE'), ctx(a))).status).toBe(200)
    expect(await db.select().from(leads)).toHaveLength(0)
  })

  it('заметка попадает во «Входящие», дерево и поиск её видят', async () => {
    expect((await R.notes.POST(req('POST', { text: '  ' }))).status).toBe(400)
    expect((await R.notes.POST(req('POST', { text: 'позвонить бухгалтеру' }))).status).toBe(200)
    expect((await (await R.kb.GET(req())).json()).pages.map((p: { title: string }) => p.title)).toEqual(['Входящие'])
    expect((await (await R.kb.GET(req('GET', undefined, true, `?q=${encodeURIComponent('бухгалтер')}`))).json()).found).toHaveLength(1)
    expect((await (await R.home.GET(req())).json()).inbox[0]).toContain('позвонить бухгалтеру')
  })

  it('проекты: список, карточка, статус этапа', async () => {
    const [p] = await db.insert(projects).values({ name: 'Сайт' }).returning()
    const [s] = await db.insert(projectStages).values({ projectId: p.id, title: 'Макет' }).returning()
    expect((await (await R.projects.GET(req())).json()).projects[0]).toMatchObject({ name: 'Сайт', stagesTotal: 1, stagesDone: 0 })
    expect((await R.stage.PATCH(req('PATCH', { status: 'done' }), ctx(s.id))).status).toBe(200)
    expect((await (await R.project.GET(req(), ctx(p.id))).json()).stages[0].status).toBe('done')
    expect((await R.project.GET(req(), ctx(NO_ID))).status).toBe(404)
    expect((await R.stage.PATCH(req('PATCH', { status: 'done' }), ctx('не-id'))).status).toBe(400)
  })

  it('музыка и состояние отвечают, кэшировать ответ нельзя', async () => {
    expect(await (await R.music.GET(req())).json()).toMatchObject({ tracks: expect.any(Array), playlists: expect.any(Array) })
    const res = await R.state.GET(req())
    expect((await res.json()).checks[0]).toMatchObject({ id: 'db', state: 'ok' })
    expect(res.headers.get('cache-control')).toBe('private, no-store')
  })
})
