import { revalidatePath } from 'next/cache'
import { denyCron } from '@/server/cron-auth'

// Образ для своего сервера собирается без базы, поэтому в готовых страницах нет работ и настроек.
// deploy/update.sh зовёт этот адрес после запуска: страницы пересоберутся из базы при первом же запросе.
export async function POST(request: Request): Promise<Response> {
  const denied = denyCron(request)
  if (denied) return denied
  revalidatePath('/', 'layout')
  return Response.json({ ok: true })
}
