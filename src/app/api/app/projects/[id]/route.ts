import { appError, appGuarded } from '@/server/app-route'
import { getProject } from '@/server/projects'

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  appGuarded(request, async () => (await getProject((await params).id)) ?? appError(404, 'not_found'))
