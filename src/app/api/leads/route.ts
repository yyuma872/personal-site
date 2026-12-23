import { after } from 'next/server'
import { getEnv } from '@/env'
import { LEAD_KIND_LABELS } from '@/lib/dashboard/leads'
import { leadInput } from '@/lib/leads'
import { notifyOwner } from '@/server/bot/notify'
import { clientIp } from '@/server/client-ip'
import { allowSender, floodMessage, leadMessage, NOTIFY_PER_HOUR, saveLead, takeSiteSlot } from '@/server/leads-intake'
import { readLimited } from '@/server/read-body'
import { isOwnRequest } from '@/server/track'

// Приём заявки с главной. Ответы только по контракту: 201, 400 invalid, 429 rate, 500 server.
// Самая длинная заявка по контракту с \uXXXX-экранированием — около 13 КБ.
const MAX_BODY = 16 * 1024

const ok = () => Response.json({ ok: true }, { status: 201 })
const invalid = () => Response.json({ error: 'invalid' }, { status: 400 })
const tooMany = () => Response.json({ error: 'rate' }, { status: 429, headers: { 'Retry-After': '3600' } })

// В лог только имя и код ошибки: в сообщении Drizzle есть параметры запроса, то есть данные посетителя.
function logFailure(where: string, e: unknown) {
  const err = e as { name?: string; code?: string; cause?: { code?: string } }
  console.error(`leads: ${where}`, err.name ?? '', err.cause?.code ?? err.code ?? '')
}

export async function POST(request: Request) {
  if (getEnv().LEADS_STORE !== 'on') return new Response(null, { status: 404 })
  if (!isOwnRequest(request.headers)) return invalid()
  try {
    if (!(await allowSender(clientIp(request)))) return tooMany()
    const raw = await readLimited(request, MAX_BODY)
    if (!raw) return invalid()
    let body: unknown
    try {
      body = JSON.parse(raw.toString('utf8'))
    } catch {
      return invalid()
    }
    // Ловушка раньше схемы: боту отвечаем как об успехе.
    const trap = (body as { website?: unknown } | null)?.website
    if (typeof trap === 'string' && trap !== '') return ok()
    const parsed = leadInput.safeParse(body)
    // Нулевой байт Postgres в text не принимает.
    if (!parsed.success || Object.values(parsed.data).some((v) => typeof v === 'string' && v.includes('\0'))) return invalid()
    const lead = parsed.data
    const slot = await takeSiteSlot()
    if (slot === null) return tooMany()
    await saveLead(lead)
    if (slot > NOTIFY_PER_HOUR + 1) return ok()
    // Заявка уже в БД: Telegram после ответа, его сбой посетителя не касается.
    after(async () => {
      try {
        if (slot > NOTIFY_PER_HOUR) return void (await notifyOwner('lead', floodMessage()))
        const { text, entities } = leadMessage(lead)
        await notifyOwner('lead', text, { entities, logText: `Новая заявка: ${LEAD_KIND_LABELS[lead.kind]}. Подробности в кабинете, раздел «Заявки».` })
      } catch (e) {
        logFailure('уведомление не отправлено', e)
      }
    })
    return ok()
  } catch (e) {
    logFailure('заявка не принята', e)
    return Response.json({ error: 'server' }, { status: 500 })
  }
}
