import type { Metadata } from 'next'
import { ProjectsView } from '@/components/dashboard/projects/ProjectsView'
import { requireOwnerPage } from '@/server/guard'
import { listProjects } from '@/server/projects'
import '@/styles/knowledge.css'
import '@/styles/portfolio-admin.css'
import '@/styles/projects.css'

export const metadata: Metadata = { title: 'Проекты' }
export const maxDuration = 60

export default async function Page() {
  await requireOwnerPage()
  return <ProjectsView initial={await listProjects()} />
}
