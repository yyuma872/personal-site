import type { LEAD_KINDS } from '@/lib/leads'

// Заявки с главной: статусы и подписи для кабинета и уведомления.
export const LEAD_STATUSES = ['new', 'in_progress', 'closed'] as const
export type LeadStatus = (typeof LEAD_STATUSES)[number]
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = { new: 'Новая', in_progress: 'В работе', closed: 'Закрыта' }
export const LEAD_KIND_LABELS: Record<(typeof LEAD_KINDS)[number], string> = { site: 'Сайт', bot: 'Бот', miniapp: 'Mini App', other: 'Другое' }

export type LeadItem = {
  id: string
  kind: (typeof LEAD_KINDS)[number]
  name: string
  contact: string
  task: string
  locale: 'ru' | 'en'
  status: LeadStatus
  consentAt: string
  consentVersion: string
  createdAt: string
}
