import { z } from 'zod'
import { appGuarded, readJson } from '@/server/app-route'
import { addInboxNote } from '@/server/bot/inbox'

const body = z.object({ text: z.string().trim().min(1).max(4000) })

// Быстрая запись во «Входящие», как у бота.
export const POST = (request: Request) =>
  appGuarded(request, async () => {
    await addInboxNote(body.parse(await readJson(request)).text)
    return { ok: true }
  })
