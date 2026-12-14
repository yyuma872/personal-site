import { ownerErrorResponse, requireOwner } from '@/server/guard'

// Заготовка: охрана уже на месте, список и загрузку документов добавит задача 6.
export async function GET() {
  try {
    await requireOwner()
  } catch (e) {
    const res = ownerErrorResponse(e)
    if (res) return res
    throw e
  }
  return Response.json({ error: 'not_implemented' }, { status: 501 })
}
