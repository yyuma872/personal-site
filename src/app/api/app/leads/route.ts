import { appGuarded } from '@/server/app-route'
import { deleteClosedLeads, listLeads } from '@/server/leads'

export const GET = (request: Request) => appGuarded(request, async () => ({ leads: await listLeads() }))
// Удаляет только закрытые заявки.
export const DELETE = (request: Request) => appGuarded(request, () => deleteClosedLeads())
