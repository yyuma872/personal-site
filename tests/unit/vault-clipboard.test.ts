import { setTimeout as sleep } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLIPBOARD_MS, copySecret } from '@/lib/vault/browser'

// Буфер и окно подменены: настоящих в node нет. Проверяется правило очистки.
let buffer: string
let canRead: boolean
let focused: boolean
let win: EventTarget
const later = async (ms = CLIPBOARD_MS) => {
  await vi.advanceTimersByTimeAsync(ms)
  // crypto.subtle.digest считается в пуле потоков: пары тиков цикла ему не всегда хватает. Эти таймеры не подменены.
  await sleep(20)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  ;[buffer, canRead, focused, win] = ['', true, true, new EventTarget()]
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', { hasFocus: () => focused })
  vi.stubGlobal('navigator', {
    clipboard: {
      writeText: async (s: string) => void (buffer = s),
      readText: async () => {
        if (!canRead) throw new Error('NotAllowedError')
        return buffer
      },
    },
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const blur = () => {
  focused = false
  win.dispatchEvent(new Event('blur'))
}
const focus = () => {
  focused = true
  win.dispatchEvent(new Event('focus'))
}

describe('копирование из сейфа', () => {
  it('через 30 секунд буфер пуст, раньше нет', async () => {
    await copySecret('пароль')
    await later(CLIPBOARD_MS - 1)
    expect(buffer).toBe('пароль')
    await later(1)
    expect(buffer).toBe('')
  })
  it('скопировали другое: чужое не трогаем', async () => {
    await copySecret('пароль')
    buffer = 'другое'
    await later()
    expect(buffer).toBe('другое')
  })
  it('второе копирование начинает отсчёт заново', async () => {
    await copySecret('раз')
    await later(20_000)
    await copySecret('два')
    await later(20_000)
    expect(buffer).toBe('два')
    await later(10_000)
    expect(buffer).toBe('')
  })
  it('вкладка не в фокусе: очистка при возвращении', async () => {
    await copySecret('пароль')
    blur()
    await later()
    expect(buffer).toBe('пароль')
    focus()
    await later(0)
    expect(buffer).toBe('')
  })
  it('чтение запрещено: чистим, только если из вкладки не уходили', async () => {
    canRead = false
    await copySecret('пароль')
    await later()
    expect(buffer).toBe('')
    await copySecret('пароль')
    blur()
    buffer = 'возможно, другое'
    focus()
    await later()
    expect(buffer).toBe('возможно, другое')
  })
})
