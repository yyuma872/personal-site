'use server'

import { eq } from 'drizzle-orm'
import { DEFAULT_LAYOUT, sanitizeLayout, type Tile } from '@/lib/dashboard/layout'
import { layoutSchema } from '@/lib/dashboard/layout-schema'
import { getDb } from './db/client'
import { dashboardLayout } from './db/schema'
import { requireOwner } from './guard'

// Server actions главной панели. Каждая сама проверяет владельца: на одну защиту proxy.ts не полагаемся.
export async function getLayout(): Promise<Tile[]> {
  const session = await requireOwner()
  const [row] = await getDb().select().from(dashboardLayout).where(eq(dashboardLayout.userId, session.user.id))
  return row ? sanitizeLayout(row.widgets) : DEFAULT_LAYOUT
}

export async function saveLayout(widgets: unknown): Promise<Tile[]> {
  const session = await requireOwner()
  const parsed = layoutSchema.parse(widgets)
  await getDb()
    .insert(dashboardLayout)
    .values({ userId: session.user.id, widgets: parsed })
    .onConflictDoUpdate({ target: dashboardLayout.userId, set: { widgets: parsed } })
  return parsed
}
