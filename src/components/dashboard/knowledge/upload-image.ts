// Загрузка картинки в страницу: multipart на /api/kb/images, в ответ адрес /api/kb/images/<pageId>/<uuid>.webp.
const MAX_BYTES = 4 * 1024 * 1024
const MESSAGES: Record<number, string> = {
  413: 'Картинка больше 4 МБ',
  415: 'Нужен PNG, JPG или WebP',
  401: 'Сессия закончилась, войдите снова',
  403: 'Нет доступа',
  429: 'Слишком часто, подождите минуту',
}

export async function uploadKbImage(pageId: string, file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error(MESSAGES[413])
  const form = new FormData()
  form.set('pageId', pageId)
  form.set('file', file)
  const res = await fetch('/api/kb/images', { method: 'POST', body: form })
  if (!res.ok) throw new Error(MESSAGES[res.status] ?? 'Не удалось загрузить картинку')
  const { url } = (await res.json()) as { url?: unknown }
  if (typeof url !== 'string' || !url.startsWith('/api/kb/images/')) throw new Error('Не удалось загрузить картинку')
  return url
}
