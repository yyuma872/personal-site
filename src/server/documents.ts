'use server'

import { z } from 'zod'
import { SITE_LOCALES, type DocItem } from '@/lib/documents'
import { sanitizeName } from './docs/file'
import { deleteDocumentById, listDocumentItems, renameDocumentById, setResumeOnSite } from './docs/store'
import { requireOwner } from './guard'

// Server actions раздела «Документы». Каждая начинается с requireOwner и проверяет вход через zod.
// Загрузка — не action, а POST /api/documents: actions ограничены 1 МБ и не дают прогресс выгрузки.

const id = z.uuid()
const name = z.string().max(1000).transform(sanitizeName).pipe(z.string().min(1, 'введите название'))

export async function listDocuments(input: unknown = {}): Promise<DocItem[]> {
  await requireOwner()
  const { q } = z.object({ q: z.string().max(200).optional() }).parse(input)
  return listDocumentItems(q)
}

export async function renameDocument(input: unknown): Promise<DocItem> {
  await requireOwner()
  const v = z.object({ id, name }).parse(input)
  return renameDocumentById(v.id, v.name)
}

export async function deleteDocument(input: unknown): Promise<void> {
  await requireOwner()
  const v = z.object({ id }).parse(input)
  await deleteDocumentById(v.id)
}

export async function setShowOnSite(input: unknown): Promise<void> {
  await requireOwner()
  const v = z.object({ id, on: z.boolean(), locale: z.enum(SITE_LOCALES) }).parse(input)
  await setResumeOnSite(v.id, v.on, v.locale)
}
