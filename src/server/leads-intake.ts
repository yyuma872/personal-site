import 'server-only'
import { createHmac } from 'node:crypto'
import { lte, sql } from 'drizzle-orm'
import type { MessageEntity } from 'grammy/types'
import { getEnv } from '@/env'
import { LEAD_KIND_LABELS } from '@/lib/dashboard/leads'
import type { LeadInput } from '@/lib/leads'
import { getDb } from './db/client'
import { leadHits, leads } from './db/schema'

// Публичная сторона заявок: проверки прав здесь нет, поэтому модуль не 'use server'.

// Версия текста согласия (messages: home.ask.consent). Меняется вместе с текстом, это держит тест consent-version.
export const CONSENT_VERSION = '2026-12-23'

// Обычному человеку хватает одной-двух отправок; 30 в час на сайт — больше, чем бывает без спама.
export const LEADS_PER_IP = 5
export const LEADS_PER_SITE = 30
const WINDOW_SECONDS = 3600
const TASK_IN_MESSAGE = 1000

export const purgeLeadHits = () => getDb().delete(leadHits).where(lte(leadHits.resetAt, sql`now()`))

// Один атомарный upsert: параллельные запросы и разные инстансы на Vercel считают общий счётчик.
async function hit(key: string, limit: number): Promise<boolean> {
  const [row] = await getDb()
    .insert(leadHits)
    .values({ key, resetAt: sql`now() + make_interval(secs => ${WINDOW_SECONDS})` })
    .onConflictDoUpdate({ target: leadHits.key, set: { count: sql`${leadHits.count} + 1` } })
    .returning({ count: leadHits.count })
  return row.count <= limit
}

export async function allowSender(ip: string): Promise<boolean> {
  await purgeLeadHits()
  return hit(createHmac('sha256', getEnv().BETTER_AUTH_SECRET).update(`lead-ip:${ip}`).digest('hex'), LEADS_PER_IP)
}

export const allowSite = () => hit('all', LEADS_PER_SITE)

export async function saveLead({ kind, name, contact, task, locale }: LeadInput): Promise<void> {
  await getDb().insert(leads).values({ kind, name, contact, task, locale, consentAt: new Date(), consentVersion: CONSENT_VERSION })
}

// Управляющие и bidi-символы: ими можно подделать вид сообщения.
const clean = (s: string) => s.replace(/(?!\n)[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '')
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
  add('\n\n', body.length > TASK_IN_MESSAGE ? `${body.slice(0, TASK_IN_MESSAGE)}…` : body)
  text += `\n\n${new URL('/dashboard/leads', getEnv().BETTER_AUTH_URL)}`
  return { text, entities }
}
