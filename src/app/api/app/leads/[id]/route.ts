import { z } from 'zod'
import { LEAD_STATUSES } from '@/lib/dashboard/leads'
import { appGuarded, appResult, readJson } from '@/server/app-route'
import { deleteLead, setLeadStatus } from '@/server/leads'

type Context = { params: Promise<{ id: string }> }
const body = z.object({ status: z.enum(LEAD_STATUSES) })

export const PATCH = (request: Request, { params }: Context) =>
  appGuarded(request, async () => appResult(await setLeadStatus((await params).id, body.parse(await readJson(request)).status)))
export const DELETE = (request: Request, { params }: Context) => appGuarded(request, async () => appResult(await deleteLead((await params).id)))
