import { appGuarded } from '@/server/app-route'
import { getServerState } from '@/server/server-state'

export const GET = (request: Request) => appGuarded(request, async () => ({ checks: await getServerState() }))
