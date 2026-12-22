import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ProjectView } from '@/components/dashboard/projects/ProjectView'
import { almatyDay } from '@/lib/dashboard/clicks'
import { requireOwnerPage } from '@/server/guard'
import { getProject, getProjectReport } from '@/server/projects'
import '@/styles/knowledge.css'
import '@/styles/portfolio-admin.css'
import '@/styles/projects.css'

export const metadata: Metadata = { title: 'Проект' }
// Синхронизация с GitHub запускается отсюда action'ом и длится до полуминуты. Открытие страницы её не ждёт.
export const maxDuration = 60

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireOwnerPage()
  const { id } = await params
  const details = await getProject(id)
  if (!details) notFound()
  const report = await getProjectReport(id, { days: 30 })
  if (!report.ok) notFound()
  return <ProjectView key={details.project.id} details={details} report={report} today={almatyDay(new Date())} />
}
