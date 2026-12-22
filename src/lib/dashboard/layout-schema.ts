import { z } from 'zod'
import { SIZES, WIDGET_IDS } from './layout'

// Отдельно от layout.ts, только для сервера: z.object в браузере пробует eval, а CSP кабинета это запрещает.
// Вход saveLayout: только известные виджеты и размеры, без повторов.
export const layoutSchema = z
  .array(z.object({ id: z.enum(WIDGET_IDS), size: z.enum(SIZES) }))
  .max(WIDGET_IDS.length)
  .refine((a) => new Set(a.map((t) => t.id)).size === a.length, { error: 'виджеты не должны повторяться' })
