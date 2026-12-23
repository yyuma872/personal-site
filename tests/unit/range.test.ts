import { describe, expect, it } from 'vitest'
import { parseRange } from '@/server/range'

describe('parseRange (RFC 9110, один диапазон)', () => {
  it.each([
    ['bytes=0-99', [0, 99]],
    ['bytes=10-', [10, 999]],
    ['bytes=-100', [900, 999]],
    ['bytes=-5000', [0, 999]],
    ['bytes=990-5000', [990, 999]],
  ])('%s', (header, [start, end]) => {
    expect(parseRange(header, 1000)).toEqual({ start, end })
  })

  it.each(['bytes=1000-', 'bytes=2000-3000', 'bytes=-0'])('%s не выполнить: 416', (header) => {
    expect(parseRange(header, 1000)).toBe('unsatisfiable')
  })

  // Такие заголовки игнорируются: отдаётся весь файл.
  it.each([null, '', 'bytes=', 'bytes=-', 'bytes=5-1', 'bytes=0-1,3-4', 'items=0-1', 'bytes=a-b', 'bytes=1e3-'])('%s', (header) => {
    expect(parseRange(header, 1000)).toBeNull()
  })
})
