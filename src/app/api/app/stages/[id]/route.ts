import { z } from 'zod'
import { appGuarded, appResult, readJson } from '@/server/app-route'
import { STAGE_STATUSES } from '@/lib/projects/types'
import { setStageStatus } from '@/server/projects'

const body = z.object({ status: z.enum(STAGE_STATUSES) })

export const PATCH = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  appGuarded(request, async () => {
    const id = z.uuid().parse((await params).id)
    return appResult(await setStageStatus(id, body.parse(await readJson(request)).status))
  })
