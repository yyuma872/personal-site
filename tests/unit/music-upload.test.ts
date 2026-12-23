import { describe, expect, it } from 'vitest'
import { createUploadQueue } from '@/components/dashboard/music/upload-queue'

const file = (name: string) => new File(['x'], name)
const tick = () => new Promise((r) => setTimeout(r))

function deferred() {
  const calls: { name: string; progress: (p: number) => void; ok: () => void; fail: (m: string) => void }[] = []
  const queue = createUploadQueue(
    (f, progress) =>
      new Promise<void>((resolve, reject) => calls.push({ name: f.name, progress, ok: () => resolve(), fail: (m) => reject(new Error(m)) })),
  )
  return { queue, calls, status: () => queue.items().map((i) => i.status) }
}

describe('очередь загрузки', () => {
  it('не больше двух файлов разом, следующий берётся после готового', async () => {
    const { queue, calls, status } = deferred()
    queue.add([file('1'), file('2'), file('3')])
    expect(calls.map((c) => c.name)).toEqual(['1', '2'])
    expect(status()).toEqual(['up', 'up', 'wait'])
    calls[0].progress(40)
    expect(queue.items()[0].pct).toBe(40)
    calls[0].ok()
    await tick()
    expect(calls.map((c) => c.name)).toEqual(['1', '2', '3'])
    expect(status()).toEqual(['done', 'up', 'up'])
  })

  it('сбой оставляет файл с текстом ошибки, «повторить» отправляет его снова', async () => {
    const { queue, calls, status } = deferred()
    queue.add([file('1')])
    calls[0].fail('Нет связи')
    await tick()
    expect(queue.items()[0]).toMatchObject({ status: 'error', error: 'Нет связи' })
    queue.retry(queue.items()[0].key)
    expect(calls).toHaveLength(2)
    calls[1].ok()
    await tick()
    expect(status()).toEqual(['done'])
  })

  it('«очистить» убирает только готовое', async () => {
    const { queue, calls } = deferred()
    queue.add([file('1'), file('2')])
    calls[0].ok()
    await tick()
    queue.clear()
    expect(queue.items().map((i) => i.name)).toEqual(['2'])
  })
})
