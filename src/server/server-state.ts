import 'server-only'
import { statfs } from 'node:fs/promises'
import { availableParallelism, freemem, loadavg, totalmem } from 'node:os'
import { sql } from 'drizzle-orm'
import { CLICKS_TZ } from '@/lib/dashboard/clicks'
import { getBotStatus } from './bot/status'
import { getDb } from './db/client'
import { currentMailMode } from './mail'
import { getStorage } from './storage'

// Раздел «Состояние»: проверки идут параллельно, каждая со своим тайм-аутом. В ответ не попадает ни текст
// исключения, ни адреса: только заранее написанные строки.

export type CheckState = 'ok' | 'warn' | 'bad' | 'off'
type Result = { state: CheckState; word: string; detail: string; percent?: number }
export type Check = Result & { id: string; label: string }

const num = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
const gb = (bytes: number) => `${num(bytes / 1024 ** 3)} ГБ`
const when = new Intl.DateTimeFormat('ru-RU', { timeZone: CLICKS_TZ, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

async function database(): Promise<Result> {
  const started = performance.now()
  await getDb().execute(sql`select 1`)
  const ms = Math.round(performance.now() - started)
  const r = await getDb().execute(sql`select pg_database_size(current_database()) as size`)
  const slow = ms > 1000
  return { state: slow ? 'warn' : 'ok', word: slow ? 'Медленно' : 'Отвечает', detail: `ответ ${ms} мс, размер ${num(Number(r.rows[0].size) / 1024 ** 2)} МБ` }
}

async function storage(): Promise<Result> {
  const s = getStorage()
  await s.ping()
  return { state: 'ok', word: 'Доступно', detail: `драйвер ${s.driver}` }
}

const BOT = { connected: ['ok', 'Подключён'], lost: ['warn', 'Нет связи'], off: ['off', 'Выключен'] } as const

async function bot(): Promise<Result> {
  const s = await getBotStatus()
  const [state, word] = BOT[s.state]
  const detail = !s.hasToken ? 'токен не задан' : s.lastUpdateAt ? `последнее сообщение ${when.format(new Date(s.lastUpdateAt))}` : 'сообщений ещё не было'
  return { state, word, detail }
}

async function mail(): Promise<Result> {
  const mode = currentMailMode()
  if (mode === 'off') return { state: 'off', word: 'Не настроена', detail: 'смена почты выключена' }
  return { state: 'ok', word: 'Настроена', detail: mode === 'smtp' ? 'SMTP' : 'запись в файл (тесты)' }
}

async function build(): Promise<Result> {
  const commit = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_SHA)?.slice(0, 7)
  const up = Math.floor(process.uptime())
  const detail = [
    commit ? `commit ${commit}` : 'commit неизвестен',
    process.env.VERCEL_ENV || process.env.NODE_ENV,
    process.env.VERCEL_REGION,
    `Node ${process.version}`,
    `процесс работает ${Math.floor(up / 3600)} ч ${Math.floor((up % 3600) / 60)} мин`,
  ]
  return { state: 'ok', word: 'Работает', detail: detail.filter(Boolean).join(' · ') }
}

function load(share: number, detail: string): Result {
  const percent = Math.min(100, Math.max(0, Math.round(share * 100)))
  const state = percent > 95 ? 'bad' : percent > 80 ? 'warn' : 'ok'
  return { state, word: `${percent}%`, detail, percent }
}

async function cpu(): Promise<Result> {
  const cores = availableParallelism()
  const avg = loadavg()[0]
  return load(avg / cores, `нагрузка за минуту ${num(avg)}, ядер ${cores}`)
}

async function memory(): Promise<Result> {
  const total = totalmem()
  const used = total - freemem()
  return load(used / total, `занято ${gb(used)} из ${gb(total)}`)
}

async function disk(): Promise<Result> {
  const s = await statfs(process.cwd())
  const used = (s.blocks - s.bavail) * s.bsize
  return load(used / (s.blocks * s.bsize), `свободно ${gb(s.bavail * s.bsize)} из ${gb(s.blocks * s.bsize)}`)
}

class Timeout extends Error {}

async function run(id: string, label: string, check: () => Promise<Result>, timeoutMs: number): Promise<Check> {
  let timer: NodeJS.Timeout | undefined
  try {
    const result = await Promise.race([check(), new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Timeout()), timeoutMs)))])
    return { id, label, ...result }
  } catch (e) {
    const slow = e instanceof Timeout
    console.error(`state: проверка ${id} не прошла`, slow ? 'timeout' : ((e as { code?: string }).code ?? ''))
    return { id, label, state: 'bad', word: 'Сбой', detail: slow ? `не ответил за ${num(timeoutMs / 1000)} с` : 'проверка не прошла, подробности в логах сервера' }
  } finally {
    clearTimeout(timer)
  }
}

export function getServerState(timeoutMs = 3000): Promise<Check[]> {
  const checks: [string, string, () => Promise<Result>][] = [
    ['db', 'База', database],
    ['storage', 'Хранилище', storage],
    ['bot', 'Бот', bot],
    ['mail', 'Почта', mail],
    ['build', 'Сборка', build],
    // На Vercel процессор, память и диск чужие и ничего не говорят о сайте.
    ...(process.env.VERCEL ? [] : ([['cpu', 'Процессор', cpu], ['memory', 'Память', memory], ['disk', 'Диск', disk]] as [string, string, () => Promise<Result>][])),
  ]
  return Promise.all(checks.map(([id, label, check]) => run(id, label, check, timeoutMs)))
}
