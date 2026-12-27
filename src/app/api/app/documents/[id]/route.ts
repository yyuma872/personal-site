import { z } from 'zod'
import { appGuarded, readJson } from '@/server/app-route'
import { deleteDocument, renameDocument } from '@/server/documents'

// Список, загрузка и сам файл — общие с кабинетом маршруты /api/documents.
type Context = { params: Promise<{ id: string }> }
const body = z.object({ name: z.string() })

export const PATCH = (request: Request, { params }: Context) =>
  appGuarded(request, async () => ({ doc: await renameDocument({ id: (await params).id, name: body.parse(await readJson(request)).name }) }))
export const DELETE = (request: Request, { params }: Context) =>
  appGuarded(request, async () => {
    await deleteDocument({ id: (await params).id })
    return { ok: true }
  })
