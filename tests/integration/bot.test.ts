import { rm } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import type { Bot } from 'grammy'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { almatyDay, lastDays } from '@/lib/dashboard/clicks'
import { getDb, getPool } from '@/server/db/client'
import { botStatus, notifications, orderClicks, pages, processedUpdates } from '@/server/db/schema'

// Переменные бота задаются до первого getEnv(): он кэширует разбор.
const TOKEN = '123456:TEST-TOKEN-abcdefghijklmnop'
const SECRET = 'whsec_test-1'
const CRON = 'cron-secret-for-tests'
process.env.TELEGRAM_BOT_TOKEN = TOKEN
process.env.TELEGRAM_WEBHOOK_SECRET = SECRET
process.env.OWNER_TG_ID = '42'
process.env.CRON_SECRET = CRON

const harness = vi.hoisted(() => ({ bot: null as unknown }))
vi.mock('@/server/bot/bot', async (orig) => {
  return { ...(await orig<typeof import('@/server/bot/bot')>()), getBot: () => harness.bot as Bot | null }
})

const { createBot } = await import('@/server/bot/bot')
const inbox = await import('@/server/bot/inbox')
const { notifyOwner } = await import('@/server/bot/notify')
const { getBotStatus } = await import('@/server/bot/status')
const botRoute = await import('@/app/api/bot/route')
const cronRoute = await import('@/app/api/cron/daily/route')
const { getStorage } = await import('@/server/storage')

type Call = { method: string; payload: Record<string, unknown> }
const calls: Call[] = []
let failMethod: string | null = null

function makeBot() {
  const bot = createBot(TOKEN, 42, { botInfo: { id: 1, is_bot: true, first_name: 'T', username: 'test_bot', can_join_groups: true, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false, has_topics_enabled: false, allows_users_to_create_topics: false, supports_guest_queries: false, needs_inline_query_location: false, has_topic_sidebar: false, can_manage_bots: false, supports_join_request_queries: false } })
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> })
    if (method === failMethod) return { ok: false, error_code: 500, description: 'boom' }
    if (method === 'getFile') return { ok: true, result: { file_id: (payload as { file_id: string }).file_id, file_unique_id: 'u', file_path: 'files/x' } } as never
    return { ok: true, result: { message_id: 1, date: 0, chat: { id: 42, type: 'private' } } } as never
  })
  return bot
}

let updateId = 1000
const from = (id: number) => ({ id, is_bot: false, first_name: 'X' })
const msg = (fromId: number, extra: Record<string, unknown>, uid = ++updateId) => ({
  update_id: uid,
  message: { message_id: uid, date: 1_800_000_000, chat: { id: fromId, type: 'private' as const, first_name: 'X' }, from: from(fromId), ...extra },
})
const replies = () => calls.filter((c) => c.method === 'sendMessage').map((c) => c.payload.text)

const db = getDb()
const ROOT = path.resolve(process.env.STORAGE_FS_DIR!)
let bot: Bot
const fetchMock = vi.fn()

afterAll(async () => {
  await getPool().end()
  await rm(ROOT, { recursive: true, force: true })
})
beforeEach(async () => {
  calls.length = 0
  failMethod = null
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  await db.delete(pages)
  await db.delete(processedUpdates)
  await db.delete(notifications)
  await db.delete(botStatus)
  await db.delete(orderClicks)
  await rm(ROOT, { recursive: true, force: true })
  bot = makeBot()
  harness.bot = bot
})

const inboxContent = async () => {
  const id = await inbox.getInboxPageId()
  const [p] = await db.select().from(pages).where((await import('drizzle-orm')).eq(pages.id, id))
  return p.content as { type: string; props: Record<string, unknown>; content?: { type: string; text?: string; href?: string }[] }[]
}

describe('заметки владельца', () => {
  it('текст попадает в «Входящие», бот отвечает', async () => {
    await bot.handleUpdate(msg(42, { text: 'купить хлеб' }))
    const blocks = await inboxContent()
    expect(blocks).toHaveLength(1)
    expect(blocks[0].type).toBe('paragraph')
    expect(blocks[0].content?.some((c) => c.text === 'купить хлеб')).toBe(true)
    expect(replies()).toEqual(['Сохранено во Входящие'])
    const [page] = await db.select().from(pages)
    expect(page).toMatchObject({ title: 'Входящие', parentId: null, version: 2 })
    expect(page.plain).toContain('купить хлеб')
  })

  it('ссылка сохраняется как ссылка', async () => {
    await bot.handleUpdate(msg(42, { text: 'https://example.com/x' }))
    const [b] = await inboxContent()
    expect(b.content?.find((c) => c.type === 'link')).toMatchObject({ href: 'https://example.com/x' })
  })

  it('фото: берётся самый большой размер, сохраняется как WebP-картинка', async () => {
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#c33' } }).png().toBuffer()
    fetchMock.mockResolvedValue(new Response(new Uint8Array(png), { status: 200 }))
    await bot.handleUpdate(
      msg(42, {
        caption: 'доска',
        photo: [
          { file_id: 'small', file_unique_id: 'a', width: 10, height: 10, file_size: 100 },
          { file_id: 'big', file_unique_id: 'b', width: 40, height: 30, file_size: 900 },
        ],
      }),
    )
    expect(calls.find((c) => c.method === 'getFile')?.payload.file_id).toBe('big')
    expect(fetchMock).toHaveBeenCalledWith(`https://api.telegram.org/file/bot${TOKEN}/files/x`, expect.anything())
    const [b] = await inboxContent()
    expect(b.type).toBe('image')
    expect(b.props.caption).toBe('доска')
    const pageId = await inbox.getInboxPageId()
    const keys = await getStorage().list(`private/kb/${pageId}/`)
    expect(keys).toHaveLength(1)
    expect(String(b.props.url)).toBe(`/api/kb/images/${pageId}/${path.basename(keys[0])}`)
    expect((await sharp(await getStorage().get(keys[0])).metadata()).format).toBe('webp')
    expect(replies()).toEqual(['Сохранено во Входящие'])
  })

  it('PDF и файл больше 4 МБ отклоняются, во «Входящие» ничего не попадает', async () => {
    await bot.handleUpdate(msg(42, { document: { file_id: 'd1', file_unique_id: 'd1', file_name: 'a.pdf', mime_type: 'application/pdf', file_size: 1000 } }))
    await bot.handleUpdate(msg(42, { document: { file_id: 'd2', file_unique_id: 'd2', file_name: 'b.zip', mime_type: 'application/zip', file_size: 4 * 1024 * 1024 + 1 } }))
    expect(replies()).toEqual(['Документы загружайте через кабинет', 'Документы загружайте через кабинет'])
    expect(calls.some((c) => c.method === 'getFile')).toBe(false)
    expect(await inboxContent()).toHaveLength(0)
  })

  it('небольшой не-PDF файл сохраняется, во «Входящих» его имя', async () => {
    fetchMock.mockResolvedValue(new Response('hello', { status: 200 }))
    await bot.handleUpdate(msg(42, { document: { file_id: 'd3', file_unique_id: 'd3', file_name: 'Заметка.TXT', mime_type: 'text/plain', file_size: 5 } }))
    const [b] = await inboxContent()
    expect(JSON.stringify(b.content)).toContain('Заметка.TXT')
    expect((await getStorage().list('private/inbox/')).length).toBe(1)
    expect(replies()).toEqual(['Сохранено во Входящие'])
  })

  it('«Входящие» создаются заново, если страницу удалили', async () => {
    const first = await inbox.getInboxPageId()
    await db.delete(pages)
    const second = await inbox.getInboxPageId()
    expect(second).not.toBe(first)
    expect(await db.select().from(pages)).toHaveLength(1)
  })

  it('параллельные заметки не теряются при конфликте версий', async () => {
    await inbox.getInboxPageId()
    await Promise.all(['a', 'b', 'c'].map((t) => inbox.addInboxNote(t)))
    expect(await inboxContent()).toHaveLength(3)
  })
})

describe('безопасность и повторы', () => {
  it('чужой id получает один ответ и ничего не записывает', async () => {
    await bot.handleUpdate(msg(99, { text: 'привет' }))
    expect(replies()).toEqual(['Это личный бот'])
    expect(await db.select().from(pages)).toHaveLength(0)
    expect(calls.some((c) => c.method === 'getFile')).toBe(false)
  })

  it('в группе чужим и анонимным админам бот молчит', async () => {
    await bot.handleUpdate({ update_id: 5001, message: { message_id: 1, date: 1, chat: { id: -100, type: 'supergroup', title: 'G' }, from: { id: 1087968824, is_bot: true, first_name: 'Group' }, text: 'x' } })
    expect(calls).toHaveLength(0)
    expect(await db.select().from(pages)).toHaveLength(0)
  })

  it('повтор update_id не дублирует запись', async () => {
    await bot.handleUpdate(msg(42, { text: 'раз' }, 7001))
    await bot.handleUpdate(msg(42, { text: 'раз' }, 7001))
    expect(await inboxContent()).toHaveLength(1)
    expect(replies()).toHaveLength(1)
  })

  it('ошибка обработки снимает отметку, повтор доставки сработает', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'))
    const u = msg(42, { photo: [{ file_id: 'p', file_unique_id: 'p', width: 1, height: 1 }] }, 7002)
    await expect(bot.handleUpdate(u)).rejects.toThrow()
    expect(await db.select().from(processedUpdates)).toHaveLength(0)
  })

  it('сбой ответа в Telegram не ломает уже сохранённую заметку и не вызывает дубль', async () => {
    failMethod = 'sendMessage'
    await bot.handleUpdate(msg(42, { text: 'важно' }, 7003))
    expect(await inboxContent()).toHaveLength(1)
  })
})

describe('webhook /api/bot', () => {
  const post = (update: unknown, secret?: string) =>
    botRoute.POST(new Request('http://localhost/api/bot', { method: 'POST', headers: { 'content-type': 'application/json', ...(secret ? { 'x-telegram-bot-api-secret-token': secret } : {}) }, body: JSON.stringify(update) }))

  it('без секрета и с неверным секретом 401, ничего не обработано', async () => {
    expect((await post(msg(42, { text: 'a' }))).status).toBe(401)
    expect((await post(msg(42, { text: 'a' }), 'wrong')).status).toBe(401)
    expect(await db.select().from(processedUpdates)).toHaveLength(0)
    expect(await db.select().from(pages)).toHaveLength(0)
  })

  it('с верным секретом update обрабатывается', async () => {
    const res = await post(msg(42, { text: 'через webhook' }), SECRET)
    expect(res.status).toBe(200)
    expect(await inboxContent()).toHaveLength(1)
  })

  it('без бота (нет токена) 503', async () => {
    harness.bot = null
    expect((await post(msg(42, { text: 'a' }), SECRET)).status).toBe(503)
  })

  it('ошибка обработки отдаёт 500 без токена в теле', async () => {
    fetchMock.mockRejectedValueOnce(new Error(`GET https://api.telegram.org/file/bot${TOKEN}/x failed`))
    const res = await post(msg(42, { photo: [{ file_id: 'p', file_unique_id: 'p', width: 1, height: 1 }] }), SECRET)
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain(TOKEN)
  })
})

describe('cron /api/cron/daily', () => {
  const get = (auth?: string) => cronRoute.GET(new Request('http://localhost/api/cron/daily', { headers: auth ? { authorization: auth } : {} }))

  it('без секрета и с неверным 401, ничего не отправлено', async () => {
    expect((await get()).status).toBe(401)
    expect((await get('Bearer nope')).status).toBe(401)
    expect((await get(`Basic ${CRON}`)).status).toBe(401)
    expect(calls).toHaveLength(0)
  })

  it('шлёт сводку за вчера, пишет уведомление, чистит старые update', async () => {
    const yesterday = lastDays(almatyDay(new Date()), 2)[0]
    await db.insert(orderClicks).values([{ day: yesterday, count: 5 }])
    await db.insert(processedUpdates).values([{ updateId: 1, at: new Date(Date.now() - 8 * 86_400_000) }, { updateId: 2, at: new Date() }])
    const res = await get(`Bearer ${CRON}`)
    expect(res.status).toBe(200)
    expect(replies()).toEqual(['Вчера: 5 кликов по «Заказать»'])
    expect(calls.find((c) => c.method === 'sendMessage')?.payload.chat_id).toBe(42)
    const rows = await db.select().from(notifications)
    expect(rows).toMatchObject([{ kind: 'daily', text: 'Вчера: 5 кликов по «Заказать»', readAt: null }])
    expect((await db.select().from(processedUpdates)).map((r) => r.updateId)).toEqual([2])
  })
})

describe('notifyOwner', () => {
  it('сбой отправки пишется в лог и не бросает, запись остаётся', async () => {
    failMethod = 'sendMessage'
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(notifyOwner('test', 'привет')).resolves.toBeUndefined()
    expect(await db.select().from(notifications)).toHaveLength(1)
    expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN)
    log.mockRestore()
  })
  it('без бота только запись', async () => {
    harness.bot = null
    await notifyOwner('test', 'тихо')
    expect(await db.select().from(notifications)).toHaveLength(1)
  })
})

describe('статус для виджета', () => {
  it('до первого update: токен есть, времени нет; после: время и «подключён»', async () => {
    expect(await getBotStatus()).toMatchObject({ state: 'lost', hasToken: true, lastUpdateAt: null })
    await bot.handleUpdate(msg(42, { text: 'x' }))
    const s = await getBotStatus()
    expect(s.state).toBe('connected')
    expect(Date.now() - new Date(s.lastUpdateAt!).getTime()).toBeLessThan(10_000)
  })
})
