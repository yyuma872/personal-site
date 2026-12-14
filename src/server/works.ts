'use server'

import { randomUUID } from 'node:crypto'
import { revalidateTag } from 'next/cache'
import { z } from 'zod'
import type { Work } from '@/content/works'
import { isMediaCover, MAX_IMAGE_BYTES, mediaKey, mediaKeyFromPath, mediaUrl, sniffImage, workId, workInput } from '@/lib/works'
import { requireOwner } from './guard'
import { getStorage } from './storage'
import { getWorkCover, insertWork, patchWork, removeWork, reorder, setWorkCover, setWorkShown } from './works-store'

// Server actions раздела «Портфолио». Каждая начинается с requireOwner, проверяет вход через zod
// и после записи сбрасывает кэш публичных страниц. { expire: 0 }: старой версии не показываем ни одного запроса.
const bust = () => revalidateTag('works', { expire: 0 })

async function dropFile(cover: string) {
  if (!isMediaCover(cover)) return
  const key = mediaKeyFromPath(cover.replace('/media/works/', '').split('/'))
  if (key) await getStorage().delete(key)
}

export async function createWork(input: unknown): Promise<Work> {
  await requireOwner()
  const work = await insertWork(workInput.parse(input))
  bust()
  return work
}

export async function updateWork(id: unknown, input: unknown): Promise<Work> {
  await requireOwner()
  const work = await patchWork(workId.parse(id), workInput.parse(input))
  bust()
  return work
}

export async function deleteWork(id: unknown): Promise<void> {
  await requireOwner()
  const cover = await removeWork(workId.parse(id))
  await dropFile(cover)
  bust()
}

export async function reorderWorks(ids: unknown): Promise<void> {
  await requireOwner()
  await reorder(z.array(workId).max(500).parse(ids))
  bust()
}

export async function setShowOnSite(id: unknown, on: unknown): Promise<void> {
  await requireOwner()
  await setWorkShown(workId.parse(id), z.boolean().parse(on))
  bust()
}

// FormData: id и file. Лимит тела action поднят до 5 МБ в next.config.ts (по умолчанию 1 МБ).
export async function uploadWorkImage(form: FormData): Promise<Work> {
  await requireOwner()
  const { id, file } = z.object({ id: workId, file: z.instanceof(File) }).parse({ id: form.get('id'), file: form.get('file') })
  if (file.size > MAX_IMAGE_BYTES) throw new Error('файл больше 4 МБ')
  const bytes = Buffer.from(await file.arrayBuffer())
  const kind = sniffImage(bytes)
  if (!kind) throw new Error('нужен PNG, JPG или WebP')
  const old = await getWorkCover(id)
  const storage = getStorage()
  const name = randomUUID()
  const key = mediaKey(id, name, kind.ext)
  await storage.put(key, bytes, kind.mime)
  let work: Work
  try {
    work = await setWorkCover(id, mediaUrl(id, name, kind.ext))
  } catch (e) {
    await storage.delete(key)
    throw e
  }
  await dropFile(old)
  bust()
  return work
}
