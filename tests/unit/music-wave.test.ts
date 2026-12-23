import { describe, expect, it } from 'vitest'
import { analyzeWave, decodeWave, encodeWave, MAX_WAVE_BYTES, WAVE_PEAKS } from '@/lib/music/wave'

const RATE = 8000
const tone = (hz: number, seconds: number, amp = 1) =>
  Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE))
const mean = (a: Uint8Array) => a.reduce((s, v) => s + v, 0) / a.length

describe('analyzeWave', () => {
  it('160 пиков и по три полосы 30 раз в секунду', () => {
    const w = analyzeWave(tone(440, 2.5), RATE)
    expect(w.peaks).toHaveLength(WAVE_PEAKS)
    expect([w.lo.length, w.mi.length, w.hi.length]).toEqual([75, 75, 75])
  })

  it('пики повторяют громкость и нормированы по самому громкому месту', () => {
    const quiet = tone(440, 1, 0.1)
    const loud = tone(440, 1, 0.4)
    const all = new Float32Array(quiet.length + loud.length)
    all.set(quiet)
    all.set(loud, quiet.length)
    const { peaks } = analyzeWave(all, RATE)
    expect(peaks[150]).toBeGreaterThanOrEqual(250)
    expect(peaks[10]).toBeGreaterThan(50)
    expect(peaks[10]).toBeLessThan(80)
  })

  it('бас попадает в нижнюю полосу, высокий тон в верхнюю', () => {
    const low = tone(50, 1)
    const high = tone(3500, 1)
    const all = new Float32Array(low.length + high.length)
    all.set(low)
    all.set(high, low.length)
    const { lo, hi } = analyzeWave(all, RATE)
    expect(mean(lo.subarray(0, 30))).toBeGreaterThan(4 * mean(lo.subarray(30)))
    expect(mean(hi.subarray(30))).toBeGreaterThan(4 * mean(hi.subarray(0, 30)))
  })

  it('тишина, пустой и очень короткий вход дают нули без NaN', () => {
    for (const samples of [new Float32Array(RATE), new Float32Array(0), new Float32Array(3)]) {
      const w = analyzeWave(samples, RATE)
      expect(w.peaks).toHaveLength(WAVE_PEAKS)
      expect(Math.max(...w.peaks)).toBe(0)
    }
  })
})

describe('encodeWave / decodeWave', () => {
  const wave = analyzeWave(tone(440, 1), RATE)

  it('симметричны, первый байт это версия', () => {
    const bytes = encodeWave(wave)
    expect(bytes[0]).toBe(1)
    expect(decodeWave(bytes)).toEqual(wave)
    // Buffer из БД и срез большего буфера разбираются так же.
    expect(decodeWave(Buffer.concat([Buffer.from([9]), bytes]).subarray(1))).toEqual(wave)
  })

  it('длинный трек обрезается до предела', () => {
    const n = 100_000
    const long = { peaks: wave.peaks, lo: new Uint8Array(n).fill(1), mi: new Uint8Array(n).fill(2), hi: new Uint8Array(n).fill(3) }
    const bytes = encodeWave(long)
    expect(bytes.length).toBeLessThanOrEqual(MAX_WAVE_BYTES)
    const back = decodeWave(bytes)!
    expect(back.lo.length).toBeGreaterThan(60_000)
    expect(back.hi.at(-1)).toBe(3)
  })

  it('битые данные дают null', () => {
    const bytes = encodeWave(wave)
    const other = bytes.slice()
    other[0] = 2
    for (const bad of [new Uint8Array(0), bytes.subarray(0, 100), bytes.subarray(0, bytes.length - 1), new Uint8Array([...bytes, 0]), other]) {
      expect(decodeWave(bad)).toBeNull()
    }
  })
})
