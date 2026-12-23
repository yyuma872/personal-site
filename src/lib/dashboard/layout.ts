// Виджеты главной панели. Порядок массива = порядок показа, у каждого блока свой размер (таблица dashboard_layout).
export const WIDGET_IDS = ['orderClicks', 'botStatus', 'quickUpload', 'recentDocs', 'recentNotes', 'player'] as const
export type WidgetId = (typeof WIDGET_IDS)[number]

// S 1×1, M 2×1, L 2×2 клетки.
export const SIZES = ['S', 'M', 'L'] as const
export type WidgetSize = (typeof SIZES)[number]
export type Tile = { id: WidgetId; size: WidgetSize }

export const WIDGETS: Record<WidgetId, { title: string; short: string; size: WidgetSize; desc: string }> = {
  orderClicks: { title: 'Клики по «Заказать»', short: 'Клики', size: 'L', desc: 'Сколько раз нажали «Заказать»' },
  botStatus: { title: 'Бот в Telegram', short: 'Бот', size: 'S', desc: 'Работает ли бот' },
  quickUpload: { title: 'Быстрая загрузка', short: 'Загрузка', size: 'S', desc: 'Положить документ в хранилище' },
  recentDocs: { title: 'Последние документы', short: 'Документы', size: 'M', desc: 'Что загружено недавно' },
  recentNotes: { title: 'Последние заметки', short: 'Заметки', size: 'M', desc: 'Что записано недавно' },
  player: { title: 'Плеер', short: 'Музыка', size: 'M', desc: 'Что играет и кнопки' },
}

export const tileOf = (id: WidgetId): Tile => ({ id, size: WIDGETS[id].size })
// Плеер добавляют сами через «Добавить блок».
export const DEFAULT_LAYOUT: Tile[] = WIDGET_IDS.filter((id) => id !== 'player').map(tileOf)

// Из БД может прийти что угодно (старая расстановка из строк, ручная правка): неизвестное и повторы отбрасываем.
export function sanitizeLayout(raw: unknown): Tile[] {
  if (!Array.isArray(raw)) return DEFAULT_LAYOUT
  const out = new Map<WidgetId, Tile>()
  for (const item of raw) {
    const { id, size } = (typeof item === 'string' ? { id: item } : (item ?? {})) as { id?: unknown; size?: unknown }
    if (!WIDGET_IDS.includes(id as WidgetId) || out.has(id as WidgetId)) continue
    const tile = tileOf(id as WidgetId)
    out.set(tile.id, SIZES.includes(size as WidgetSize) ? { id: tile.id, size: size as WidgetSize } : tile)
  }
  return [...out.values()]
}
