import { z } from 'zod'

// Виджеты главной панели. Порядок массива = порядок показа (таблица dashboard_layout).
export const WIDGET_IDS = ['orderClicks', 'botStatus', 'quickUpload', 'recentDocs', 'recentNotes'] as const
export type WidgetId = (typeof WIDGET_IDS)[number]

export type WidgetSize = 'L' | 'M' | 'W' | 'S'
export const WIDGETS: Record<WidgetId, { title: string; map: string; size: WidgetSize; desc: string }> = {
  orderClicks: { title: 'Клики по «Заказать»', map: 'Клики', size: 'L', desc: 'Сколько раз нажали «Заказать»' },
  botStatus: { title: 'Бот в Telegram', map: 'Бот', size: 'S', desc: 'Работает ли бот' },
  quickUpload: { title: 'Быстрая загрузка', map: 'Загрузка', size: 'S', desc: 'Положить документ в хранилище' },
  recentDocs: { title: 'Последние документы', map: 'Документы', size: 'M', desc: 'Что загружено недавно' },
  recentNotes: { title: 'Последние заметки', map: 'Заметки', size: 'M', desc: 'Что записано недавно' },
}
export const SIZE_NAME: Record<WidgetSize, string> = {
  L: 'Большой блок',
  M: 'Средний блок',
  W: 'Широкий блок',
  S: 'Маленький блок',
}

export const DEFAULT_LAYOUT: WidgetId[] = ['orderClicks', 'botStatus', 'quickUpload', 'recentDocs', 'recentNotes']

// Вход saveLayout: только известные виджеты, без повторов.
export const layoutSchema = z
  .array(z.enum(WIDGET_IDS))
  .max(WIDGET_IDS.length)
  .refine((a) => new Set(a).size === a.length, { error: 'виджеты не должны повторяться' })

// Из БД может прийти что угодно (старая версия, ручная правка): неизвестное отбрасываем, повторы тоже.
export function sanitizeLayout(raw: unknown): WidgetId[] {
  if (!Array.isArray(raw)) return DEFAULT_LAYOUT
  const known = raw.filter((x): x is WidgetId => WIDGET_IDS.includes(x as WidgetId))
  return [...new Set(known)]
}
