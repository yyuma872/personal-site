import 'server-only'
import { createHmac } from 'node:crypto'
import { lt, lte, sql } from 'drizzle-orm'
import type { MessageEntity } from 'grammy/types'
import { getEnv } from '@/env'
import { LEAD_KIND_LABELS } from '@/lib/dashboard/leads'
import type { LeadInput } from '@/lib/leads'
import { getDb } from './db/client'
import { leadHits, leads } from './db/schema'

// Публичная сторона заявок: проверки прав здесь нет, поэтому модуль не 'use server'.

// Версия текста согласия (messages: home.ask.consent). Меняется вместе с текстом, это держит тест consent-version.
export const CONSENT_VERSION = '2026-12-25'

// Обычному человеку хватает одной-двух отправок. Сеть /48 — один абонент или хостер: без неё он перебирает свои /64.
export const LEADS_PER_IP = 5
export const LEADS_PER_NET = 10
// После 30 заявок в час они сохраняются молча: спам не засыпает Telegram, но и форму другим не закрывает.
export const NOTIFY_PER_HOUR = 30
// Жёсткий предел защищает только базу.
export const LEADS_PER_SITE = 300
const WINDOW_SECONDS = 3600
const TASK_IN_MESSAGE = 1000

export const purgeLeadHits = () => getDb().delete(leadHits).where(lte(leadHits.resetAt, sql`now()`))

// Срок хранения обещан в политике (messages: docs.policyStore). Чистит /api/cron/daily.
export const KEEP_LEADS_MONTHS = 12
export const purgeOldLeads = () => getDb().delete(leads).where(lt(leads.createdAt, sql`now() - make_interval(months => ${KEEP_LEADS_MONTHS})`))

// Один атомарный upsert: параллельные запросы и разные инстансы на Vercel считают общий счётчик.
async function hit(key: string): Promise<number> {
  const [row] = await getDb()
    .insert(leadHits)
    .values({ key, resetAt: sql`now() + make_interval(secs => ${WINDOW_SECONDS})` })
    .onConflictDoUpdate({ target: leadHits.key, set: { count: sql`${leadHits.count} + 1` } })
    .returning({ count: leadHits.count })
  return row.count
}

const hash = (value: string) => createHmac('sha256', getEnv().BETTER_AUTH_SECRET).update(`lead-ip:${value}`).digest('hex')

// getIP отдаёт IPv6 развёрнутым и уже обрезанным до /64; первые три группы — сеть /48.
const net48 = (ip: string) => (ip.includes(':') ? ip.split(':').slice(0, 3).join(':') : null)

export async function allowSender(ip: string): Promise<boolean> {
  await purgeLeadHits()
  // Адрес не определён (TRUSTED_PROXY пуст): общий ключ закрыл бы форму всем после пяти запросов, остаётся предел на сайт.
  if (ip === 'shared') return true
  if ((await hit(hash(ip))) > LEADS_PER_IP) return false
  const net = net48(ip)
  return !net || (await hit(hash(`${net}::/48`))) <= LEADS_PER_NET
}

// Номер заявки за час или null, если предел базы исчерпан.
export async function takeSiteSlot(): Promise<number | null> {
  const n = await hit('all')
  return n <= LEADS_PER_SITE ? n : null
}

export async function saveLead({ kind, name, contact, task, locale }: LeadInput): Promise<void> {
  await getDb().insert(leads).values({ kind, name, contact, task, locale, consentAt: new Date(), consentVersion: CONSENT_VERSION })
}

// Управляющие и bidi-символы: ими можно подделать вид сообщения.
// toWellFormed: половину эмодзи (после обрезки или из JSON) Telegram может не принять.
const clean = (s: string) => s.toWellFormed().replace(/(?!\n)[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '')
const oneLine = (s: string) => clean(s.replace(/\s+/g, ' '))

// Без parse_mode: разметку экранировать не нужно. Слова посетителя идут сущностями code —
// внутри них Telegram не делает ссылок, упоминаний и команд, а нажатие копирует текст.
export function leadMessage({ kind, name, contact, task, locale }: LeadInput): { text: string; entities: MessageEntity[] } {
  let text = `Новая заявка: ${LEAD_KIND_LABELS[kind]} (${locale})`
  const entities: MessageEntity[] = []
  const add = (label: string, value: string) => {
    text += label
    if (!value) return
    entities.push({ type: 'code', offset: text.length, length: value.length })
    text += value
  }
  const body = clean(task)
  add('\nИмя: ', oneLine(name))
  add('\nКонтакт: ', oneLine(contact))
  add('\n\n', body.length > TASK_IN_MESSAGE ? `${body.slice(0, TASK_IN_MESSAGE).toWellFormed()}…` : body)
  text += `\n\n${new URL('/dashboard/leads', getEnv().BETTER_AUTH_URL)}`
  return { text, entities }
}

// Одна сводка вместо потока сообщений, когда за час пришло слишком много.
export const floodMessage = () =>
  `За час пришло больше ${NOTIFY_PER_HOUR} заявок, похоже на спам. Следующие сохраняются без уведомлений: ${new URL('/dashboard/leads', getEnv().BETTER_AUTH_URL)}`
