import { z } from 'zod'

// Без jitless zod пробует eval, и под CSP сайта браузер пишет нарушение.
z.config({ jitless: true })

export const LEAD_KINDS = ['site', 'bot', 'miniapp', 'other'] as const
export const LEAD_LIMITS = { name: 80, contact: 120, task: 2000 } as const

// Контракт POST /api/leads: форма проверяет им ввод, сервер переиспользует. website — ловушка для ботов.
export const leadInput = z.object({
  kind: z.enum(LEAD_KINDS),
  name: z.string().trim().min(1).max(LEAD_LIMITS.name),
  contact: z.string().trim().min(3).max(LEAD_LIMITS.contact),
  task: z.string().trim().max(LEAD_LIMITS.task),
  consent: z.literal(true),
  locale: z.enum(['ru', 'en']),
  website: z.literal(''),
})

export type LeadInput = z.infer<typeof leadInput>
