// Данные волны: считаются из самого файла заранее (звук не идёт через WebAudio, иначе iPhone глушит музыку
// при блокировке экрана). Алгоритм из прототипа design/mockups/15-player.html. Все значения 0..255.
// Формат байтов: версия (1), число кадров n (uint32 LE), 160 пиков, затем n басов, n середины, n верхов.

export const WAVE_PEAKS = 160
export const WAVE_FPS = 30
export const MAX_WAVE_BYTES = 200 * 1024
const VERSION = 1
const HEADER = 5
const MAX_FRAMES = Math.floor((MAX_WAVE_BYTES - HEADER - WAVE_PEAKS) / 3)

export type Wave = { peaks: Uint8Array; lo: Uint8Array; mi: Uint8Array; hi: Uint8Array }

const toBytes = (values: Float32Array, scale: number) => Uint8Array.from(values, (v) => Math.round(Math.min(1, v / scale) * 255) || 0)

function peaksOf(samples: Float32Array): Uint8Array {
  const rms = new Float32Array(WAVE_PEAKS)
  for (let i = 0; i < WAVE_PEAKS; i++) {
    const from = Math.floor((i * samples.length) / WAVE_PEAKS)
    const to = Math.floor(((i + 1) * samples.length) / WAVE_PEAKS)
    let sum = 0
    let n = 0
    // Каждого восьмого сэмпла для огибающей достаточно.
    for (let j = from; j < to; j += 8, n++) sum += samples[j] ** 2
    rms[i] = n ? Math.sqrt(sum / n) : 0
  }
  return toBytes(rms, Math.max(...rms, 0.001))
}

// Три полосы: до 140 Гц, до 1800 Гц и выше (однополюсные фильтры).
export function analyzeWave(samples: Float32Array, sampleRate: number): Wave {
  const n = Math.floor((samples.length * WAVE_FPS) / sampleRate)
  const bands = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]
  const a = 1 - Math.exp((-2 * Math.PI * 140) / sampleRate)
  const b = 1 - Math.exp((-2 * Math.PI * 1800) / sampleRate)
  let low = 0
  let mid = 0
  for (let i = 0; i < n; i++) {
    // Границы от начала файла: кадры не уплывают, когда частота не делится на 30.
    const from = Math.floor((i * sampleRate) / WAVE_FPS)
    const to = Math.floor(((i + 1) * sampleRate) / WAVE_FPS)
    let x = 0
    let y = 0
    let z = 0
    for (let j = from; j < to; j++) {
      const v = samples[j]
      low += a * (v - low)
      mid += b * (v - mid)
      x += low * low
      y += (mid - low) ** 2
      z += (v - mid) ** 2
    }
    const size = to - from
    bands[0][i] = Math.sqrt(x / size)
    bands[1][i] = Math.sqrt(y / size)
    bands[2][i] = Math.sqrt(z / size)
  }
  // Норма по 97-му перцентилю: одиночный щелчок не прижимает всю дорожку.
  const [lo, mi, hi] = bands.map((f) => toBytes(f, f.slice().sort()[Math.floor(n * 0.97)] || 1))
  return { peaks: peaksOf(samples), lo, mi, hi }
}

export function encodeWave({ peaks, lo, mi, hi }: Wave): Uint8Array {
  const n = Math.min(lo.length, MAX_FRAMES)
  const out = new Uint8Array(HEADER + WAVE_PEAKS + 3 * n)
  out[0] = VERSION
  new DataView(out.buffer).setUint32(1, n, true)
  out.set(peaks, HEADER)
  ;[lo, mi, hi].forEach((band, i) => out.set(band.subarray(0, n), HEADER + WAVE_PEAKS + i * n))
  return out
}

export function decodeWave(bytes: Uint8Array): Wave | null {
  if (bytes.length < HEADER + WAVE_PEAKS || bytes.length > MAX_WAVE_BYTES || bytes[0] !== VERSION) return null
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1, true)
  if (bytes.length !== HEADER + WAVE_PEAKS + 3 * n) return null
  // Копии, а не срезы: у Buffer из БД subarray и slice ведут себя по-разному.
  const part = (from: number, length: number) => new Uint8Array(bytes.subarray(from, from + length))
  const bands = HEADER + WAVE_PEAKS
  return { peaks: part(HEADER, WAVE_PEAKS), lo: part(bands, n), mi: part(bands + n, n), hi: part(bands + 2 * n, n) }
}
