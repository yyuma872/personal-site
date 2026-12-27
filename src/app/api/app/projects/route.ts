import { appGuarded } from '@/server/app-route'
import { listProjects } from '@/server/projects'

export const GET = (request: Request) => appGuarded(request, async () => ({ projects: await listProjects() }))
