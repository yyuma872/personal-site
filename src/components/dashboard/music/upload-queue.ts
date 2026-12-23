// Очередь загрузки: по два файла, ошибка остаётся в списке и повторяется кнопкой. Сама отправка приходит снаружи.
export type UploadItem = { key: number; name: string; size: number; pct: number; status: 'wait' | 'up' | 'done' | 'error'; error: string }

const AT_ONCE = 2

export function createUploadQueue(send: (file: File, progress: (pct: number) => void) => Promise<void>) {
  let items: UploadItem[] = []
  let last = 0
  const files = new Map<number, File>()
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach((f) => f())
  const patch = (key: number, p: Partial<UploadItem>) => {
    items = items.map((i) => (i.key === key ? { ...i, ...p } : i))
    emit()
  }

  function pump() {
    let free = AT_ONCE - items.filter((i) => i.status === 'up').length
    for (const { key } of items.filter((i) => i.status === 'wait')) {
      if (free-- <= 0) return
      patch(key, { status: 'up', pct: 0, error: '' })
      send(files.get(key)!, (pct) => patch(key, { pct })).then(
        () => {
          files.delete(key)
          patch(key, { status: 'done', pct: 100 })
          pump()
        },
        (e: Error) => {
          patch(key, { status: 'error', error: e.message || 'Не удалось загрузить.' })
          pump()
        },
      )
    }
  }

  return {
    items: () => items,
    subscribe(f: () => void) {
      listeners.add(f)
      return () => void listeners.delete(f)
    },
    add(list: Iterable<File>) {
      for (const file of list) {
        files.set(++last, file)
        items = [...items, { key: last, name: file.name, size: file.size, pct: 0, status: 'wait', error: '' }]
      }
      emit()
      pump()
    },
    retry(key: number) {
      patch(key, { status: 'wait' })
      pump()
    },
    // Убрать готовые строки; drop убирает одну (в том числе с ошибкой).
    clear() {
      items = items.filter((i) => i.status !== 'done')
      emit()
    },
    drop(key: number) {
      files.delete(key)
      items = items.filter((i) => i.key !== key)
      emit()
    },
  }
}
