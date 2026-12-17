// Путь файла «Входящих»: ровно один сегмент `<uuid>` или `<uuid>.<ext>`. Всё остальное до хранилища не доходит.
const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.[a-z0-9]{1,8})?$/

export const inboxFileUrl = (name: string) => `/api/inbox/files/${name}`

export function parseInboxFile(segments: string[]): string | null {
  if (segments.length !== 1 || !NAME.test(segments[0])) return null
  return `private/inbox/${segments[0]}`
}
