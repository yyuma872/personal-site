import { eq, sql } from 'drizzle-orm'
import type { Bot } from 'grammy'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAuth } from '@/server/auth'
import { getDb, getPool } from '@/server/db/client'
import { leadHits, leads, notifications, user } from '@/server/db/schema'
import { OwnerError } from '@/server/guard-core'
import { createOwner } from '@/server/owner'
import { cookieHeader, enableTotp, totpCode } from '../setup/auth'

// Приём заявок и раздел кабинета. Охрана настоящая (requireOwner → сессия → БД), подменены next/headers,
// after() (выполняется по flush) и транспорт Telegram.
const TOKEN = '123456:TEST-TOKEN-abcdefghijklmnop'
const CRON = 'cron-secret-for-tests'
process.env.TELEGRAM_BOT_TOKEN = TOKEN
process.env.OWNER_TG_ID = '42'
process.env.CRON_SECRET = CRON
process.env.LEADS_STORE = 'on'

const h = vi.hoisted(() => ({ cookie: '', bot: null as unknown, tasks: [] as (() => unknown)[] }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ cookie: h.cookie }) }))
vi.mock('next/server', () => ({ after: (task: () => unknown) => void h.tasks.push(task) }))
vi.mock('@/server/bot/bot', async (orig) => ({
  ...(await orig<typeof import('@/server/bot/bot')>()),
  getBot: () => h.bot as Bot | null,
}))

const { createBot } = await import('@/server/bot/bot')
const { POST } = await import('@/app/api/leads/route')
const actions = await import('@/server/leads')
const { allowSender, CONSENT_VERSION, purgeOldLeads } = await import('@/server/leads-intake')
const cronRoute = await import('@/app/api/cron/daily/route')

type Sent = { chat_id: number; text: string; parse_mode?: string; entities?: { type: string; offset: number; length: number }[]; link_preview_options?: { is_disabled?: boolean } }
const sent: Sent[] = []
let telegramDown = false

function makeBot() {
  const bot = createBot(TOKEN, 42, { botInfo: { id: 1, is_bot: true, first_name: 'T', username: 'test_bot' } as never })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage') sent.push(payload as unknown as Sent)
    if (telegramDown) return { ok: false, error_code: 500, description: 'boom' }
    return { ok: true, result: { message_id: 1, date: 0, chat: { id: 42, type: 'private' } } } as never
  })
  return bot
}

const db = getDb()
const good = { kind: 'bot', name: 'Айдана', contact: '@aidana', task: 'Нужен бот для записи', consent: true, locale: 'ru', website: '' }

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request('http://site.test/api/leads', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://site.test', host: 'site.test', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}
const flush = async () => {
  for (const task of h.tasks.splice(0)) await task()
}
async function send(body: unknown = good, headers: Record<string, string> = {}) {
  const res = await POST(request(body, headers))
  await flush()
  return { status: res.status, body: await res.json() }
}
const from = (ip: string) => ({ 'x-real-ip': ip })
const rows = () => db.select().from(leads)

// ----- Пользователи -----

const OWNER = process.env.OWNER_EMAIL!
const STRANGER = 'leads-stranger@test.local'
const PASSWORD = 'leads test password'
const auth = getAuth()
let owner = ''
let stranger = ''

async function session(email: string): Promise<string> {
  await createOwner(auth, { email, password: PASSWORD })
  const uri = await enableTotp(auth, email, PASSWORD)
  const first = await auth.api.signInEmail({ body: { email, password: PASSWORD }, returnHeaders: true })
  const verified = await auth.api.verifyTOTP({
    body: { code: totpCode(uri, Math.floor(Date.now() / 30_000) * 30_000) },
    headers: new Headers({ cookie: cookieHeader(first.headers.getSetCookie()) }),
    returnHeaders: true,
  })
  return cookieHeader(verified.headers.getSetCookie())
}

async function dropUsers() {
  await db.delete(user).where(eq(user.email, OWNER))
  await db.delete(user).where(eq(user.email, STRANGER))
  await db.execute(sql`delete from rate_limit`)
}

beforeAll(async () => {
  await db.execute(sql`delete from site_settings where key = 'owner_email'`)
  await dropUsers()
  owner = await session(OWNER)
  stranger = await session(STRANGER)
})

afterAll(async () => {
  await db.delete(leads)
  await db.delete(leadHits)
  await db.delete(notifications)
  await dropUsers()
  await getPool().end()
})

beforeEach(async () => {
  vi.unstubAllEnvs()
  vi.stubEnv('TRUSTED_PROXY', 'nginx')
  h.cookie = ''
  h.bot = makeBot()
  h.tasks.length = 0
  sent.length = 0
  telegramDown = false
  await db.delete(leads)
  await db.delete(leadHits)
  await db.delete(notifications)
})

describe('POST /api/leads: сохранение', () => {
  it('201 {ok:true}, в БД поля заявки, статус «новая», время и версия согласия', async () => {
    const before = Date.now()
    expect(await send({ ...good, name: '  Айдана  ' })).toEqual({ status: 201, body: { ok: true } })
    const [lead, ...rest] = await rows()
    expect(rest).toEqual([])
    expect(lead).toMatchObject({ kind: 'bot', name: 'Айдана', contact: '@aidana', task: 'Нужен бот для записи', locale: 'ru', status: 'new', consentVersion: CONSENT_VERSION })
    expect(lead.consentAt.getTime()).toBeGreaterThanOrEqual(before - 5_000)
    expect(Object.keys(lead).sort()).toEqual(['consentAt', 'consentVersion', 'contact', 'createdAt', 'id', 'kind', 'locale', 'name', 'status', 'task'])
  })

  it('IP в открытом виде не хранится нигде', async () => {
    await send(good, from('203.0.113.77'))
    const dump = JSON.stringify([await rows(), await db.select().from(leadHits), await db.select().from(notifications)])
    expect(dump).not.toContain('203.0.113')
  })

  it('пустая задача принимается', async () => {
    expect((await send({ ...good, task: '' })).status).toBe(201)
  })
})

describe('POST /api/leads: отказы', () => {
  it.each([
    ['без согласия', { ...good, consent: false }],
    ['длинное имя', { ...good, name: 'а'.repeat(81) }],
    ['пустое имя', { ...good, name: '   ' }],
    ['чужой тип', { ...good, kind: 'evil' }],
    ['чужой язык', { ...good, locale: 'de' }],
    ['нет поля ловушки', { ...good, website: undefined }],
    ['нулевой байт', { ...good, task: 'a\u0000b' }],
    ['не JSON', '{oops'],
    ['не объект', 'null'],
  ])('%s: 400 {error:invalid}, ничего не сохранено и не отправлено', async (_, body) => {
    expect(await send(body)).toEqual({ status: 400, body: { error: 'invalid' } })
    expect(await rows()).toEqual([])
    expect(sent).toEqual([])
  })

  it('слишком большое тело (по Content-Length и без него)', async () => {
    const huge = JSON.stringify({ ...good, extra: 'x'.repeat(20_000) })
    expect(await send(huge, { 'content-length': String(huge.length) })).toEqual({ status: 400, body: { error: 'invalid' } })
    expect(await send(huge)).toEqual({ status: 400, body: { error: 'invalid' } })
    expect(await rows()).toEqual([])
  })

  it('самая длинная заявка по контракту в предел помещается', async () => {
    const max = { ...good, name: 'я'.repeat(80), contact: 'я'.repeat(120), task: '\u0001'.repeat(2000) }
    expect((await send(max)).status).toBe(201)
  })

  it.each([
    ['чужой Origin', { origin: 'https://evil.example' }],
    ['без Origin', { origin: '' }],
    ['cross-site по Sec-Fetch-Site', { 'sec-fetch-site': 'cross-site' }],
  ])('%s: отказ без записи', async (_, headers) => {
    expect(await send(good, headers)).toEqual({ status: 400, body: { error: 'invalid' } })
    expect(await rows()).toEqual([])
    expect(sent).toEqual([])
  })

  it('ловушка заполнена: 201, но ничего не сохранено и не отправлено', async () => {
    expect(await send({ ...good, website: 'http://spam.example' })).toEqual({ status: 201, body: { ok: true } })
    expect(await send({ website: 'x' })).toEqual({ status: 201, body: { ok: true } })
    expect(await rows()).toEqual([])
    expect(await db.select().from(notifications)).toEqual([])
    expect(sent).toEqual([])
  })

  it('сбой БД: 500 {error:server}, в логе нет данных посетителя', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await db.execute(sql`alter table leads rename to leads_off`)
    try {
      expect(await send()).toEqual({ status: 500, body: { error: 'server' } })
    } finally {
      await db.execute(sql`alter table leads_off rename to leads`)
    }
    expect(log).toHaveBeenCalled()
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Айдана|aidana/)
    log.mockRestore()
  })
})

describe('POST /api/leads: частота', () => {
  it('с одного адреса 5 в час, шестая 429; другой адрес не задет', async () => {
    for (let i = 0; i < 5; i++) expect((await send(good, from('198.51.100.1'))).status).toBe(201)
    expect(await send(good, from('198.51.100.1'))).toEqual({ status: 429, body: { error: 'rate' } })
    expect((await send(good, from('198.51.100.2'))).status).toBe(201)
    expect(await rows()).toHaveLength(6)
  })

  it('параллельные запросы предел не обходят', async () => {
    const statuses = await Promise.all(Array.from({ length: 12 }, async () => (await POST(request(good, from('198.51.100.3')))).status))
    expect(statuses.filter((s) => s === 201)).toHaveLength(5)
    expect(await rows()).toHaveLength(5)
  })

  it('через час окно открывается снова, старые хеши удаляются', async () => {
    for (let i = 0; i < 6; i++) await send(good, from('198.51.100.4'))
    await db.update(leadHits).set({ resetAt: new Date(Date.now() - 1000) })
    expect((await send(good, from('198.51.100.5'))).status).toBe(201)
    // Остались только счётчики этого запроса: его адрес и общий.
    expect(await db.select().from(leadHits)).toHaveLength(2)
    expect((await send(good, from('198.51.100.4'))).status).toBe(201)
  })

  it('IPv6: соседние /64 одной сети /48 вместе не больше 10 в час, чужая сеть не задета', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 14; i++) statuses.push((await send(good, from(`2001:db8:abcd:${i}::1`))).status)
    expect(statuses.filter((s) => s === 201)).toHaveLength(10)
    expect((await send(good, from('2001:db8:abce:1::1'))).status).toBe(201)
  })

  // Напрямую: вне production Better Auth вместо «адреса нет» подставляет 127.0.0.1.
  it('адрес не определён (TRUSTED_PROXY пуст в production): общий ключ форму никому не закрывает', async () => {
    for (let i = 0; i < 8; i++) expect(await allowSender('shared')).toBe(true)
    expect(await db.select().from(leadHits)).toEqual([])
  })

  it('после 30 заявок в час форма работает дальше, владельцу одна сводка; мусор и неверные данные счёт не тратят', async () => {
    for (let i = 0; i < 10; i++) await send({ ...good, consent: false }, from(`192.0.2.${i}`))
    for (let i = 0; i < 10; i++) await send({ ...good, website: 'x' }, from(`192.0.2.${i + 20}`))
    for (let i = 0; i < 30; i++) expect((await send(good, from(`203.0.113.${i}`))).status).toBe(201)
    expect(sent).toHaveLength(30)
    for (let i = 0; i < 3; i++) expect((await send(good, from(`203.0.113.${i + 100}`))).status).toBe(201)
    expect(await rows()).toHaveLength(33)
    expect(sent).toHaveLength(31)
    expect(sent[30].text).toContain('похоже на спам')
  })

  it('жёсткий предел защищает базу: 429 после 300 в час', async () => {
    await send()
    await db.update(leadHits).set({ count: 300 }).where(eq(leadHits.key, 'all'))
    expect(await send(good, from('203.0.113.201'))).toEqual({ status: 429, body: { error: 'rate' } })
    expect(await rows()).toHaveLength(1)
  })

  it('нет таблицы lead_hits: суточная задача всё равно выполняется', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await db.execute(sql`alter table lead_hits rename to lead_hits_off`)
    try {
      const res = await cronRoute.GET(new Request('http://site.test/api/cron/daily', { headers: { authorization: `Bearer ${CRON}` } }))
      expect(res.status).toBe(200)
    } finally {
      await db.execute(sql`alter table lead_hits_off rename to lead_hits`)
      log.mockRestore()
    }
  })

  it('daily cron убирает просроченные хеши', async () => {
    await send()
    await db.update(leadHits).set({ resetAt: new Date(Date.now() - 1000) })
    const res = await cronRoute.GET(new Request('http://site.test/api/cron/daily', { headers: { authorization: `Bearer ${CRON}` } }))
    expect(res.status).toBe(200)
    expect(await db.select().from(leadHits)).toEqual([])
  })
})

describe('уведомление в Telegram', () => {
  it('уходит владельцу после ответа; текст посетителя в code, без разметки, ссылок и превью', async () => {
    const res = await POST(request({ ...good, name: 'Ай<b>\nСвязь: чужая', contact: 'https://evil.example', task: 'смотри http://evil.example \u202e @spam' }))
    expect(res.status).toBe(201)
    expect(sent).toEqual([]) // ответ посетителю не ждёт Telegram
    await flush()
    const [m] = sent
    expect(m.chat_id).toBe(42)
    expect(m.parse_mode).toBeUndefined()
    expect(m.link_preview_options).toEqual({ is_disabled: true })
    expect(m.text).not.toContain('\u202e')
    const code = m.entities!.map((e) => {
      expect(e.type).toBe('code')
      return m.text.slice(e.offset, e.offset + e.length)
    })
    expect(code).toEqual(['Ай<b> Связь: чужая', 'https://evil.example', 'смотри http://evil.example  @spam'])
    expect(m.text).toContain('/dashboard/leads')
  })

  it('длинная задача обрезается', async () => {
    await send({ ...good, task: 'я'.repeat(2000) })
    expect(sent[0].text.length).toBeLessThan(1500)
    expect(sent[0].text).toContain('…')
  })

  it('эмодзи на границе обрезки и одиночный суррогат в имени не портят сообщение', async () => {
    await send({ ...good, name: 'Ай\ud800да', task: 'a'.repeat(999) + '😀 хвост' })
    expect(sent[0].text.isWellFormed()).toBe(true)
  })

  it('в журнал уведомлений (лента Mini App) данные посетителя не пишутся', async () => {
    await send()
    const journal = await db.select().from(notifications)
    expect(journal).toHaveLength(1)
    expect(journal[0].kind).toBe('lead')
    expect(journal[0].text).not.toMatch(/Айдана|aidana|записи/)
  })

  it('сбой Telegram: посетитель видит 201, заявка сохранена', async () => {
    telegramDown = true
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await send()).status).toBe(201)
    expect(await rows()).toHaveLength(1)
    expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN)
    log.mockRestore()
  })

  it('бот не настроен: заявка принята', async () => {
    h.bot = null
    expect((await send()).status).toBe(201)
    expect(await rows()).toHaveLength(1)
  })
})

describe('кабинет: доступ и действия', () => {
  const UNKNOWN = '00000000-0000-4000-8000-000000000000'
  const calls = (id: string) => [
    () => actions.listLeads(),
    () => actions.countNewLeads(),
    () => actions.setLeadStatus(id, 'closed'),
    () => actions.deleteLead(id),
    () => actions.deleteClosedLeads(),
  ]

  it.each([
    ['без входа', false, 401],
    ['чужой пользователь с TOTP', true, 403],
  ] as const)('%s: всё отказывает, заявка цела', async (_, signedIn, status) => {
    await send()
    const [lead] = await rows()
    h.cookie = signedIn ? stranger : ''
    for (const call of calls(lead.id)) await expect(call()).rejects.toMatchObject(new OwnerError(status))
    expect(await rows()).toMatchObject([{ id: lead.id, status: 'new' }])
  })

  it('удаление закрытых не трогает новые и те, что в работе', async () => {
    for (const name of ['Новая', 'В работе', 'Закрытая']) await send({ ...good, name })
    h.cookie = owner
    const id = async (name: string) => (await rows()).find((r) => r.name === name)!.id
    await actions.setLeadStatus(await id('В работе'), 'in_progress')
    await actions.setLeadStatus(await id('Закрытая'), 'closed')
    expect(await actions.deleteClosedLeads()).toEqual({ ok: true })
    expect((await rows()).map((r) => r.name).sort()).toEqual(['В работе', 'Новая'])
  })

  it('срок хранения: удаляются только заявки старше 12 месяцев', async () => {
    for (const name of ['Старая', 'Почти год']) await send({ ...good, name })
    await db.update(leads).set({ createdAt: sql`now() - interval '12 months 1 day'` }).where(eq(leads.name, 'Старая'))
    await db.update(leads).set({ createdAt: sql`now() - interval '11 months'` }).where(eq(leads.name, 'Почти год'))
    await purgeOldLeads()
    expect((await rows()).map((r) => r.name)).toEqual(['Почти год'])
  })

  it('владелец: список новыми сверху, счётчик, смена статуса, удаление', async () => {
    await send({ ...good, name: 'Первая' })
    await send({ ...good, name: 'Вторая' })
    h.cookie = owner
    const list = await actions.listLeads()
    expect(list.map((l) => l.name)).toEqual(['Вторая', 'Первая'])
    expect(await actions.countNewLeads()).toBe(2)
    expect(await actions.setLeadStatus(list[0].id, 'in_progress')).toEqual({ ok: true })
    expect(await actions.countNewLeads()).toBe(1)
    expect((await actions.listLeads())[0].status).toBe('in_progress')
    expect(await actions.deleteLead(list[0].id)).toEqual({ ok: true })
    expect((await actions.listLeads()).map((l) => l.name)).toEqual(['Первая'])
  })

  it('неверный id или статус: ошибка значением', async () => {
    h.cookie = owner
    for (const res of [
      await actions.setLeadStatus('не uuid', 'closed'),
      await actions.setLeadStatus(UNKNOWN, 'closed'),
      await actions.setLeadStatus(UNKNOWN, 'spam' as never),
      await actions.deleteLead(UNKNOWN),
    ])
      expect(res).toMatchObject({ ok: false })
  })
})
