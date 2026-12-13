import { describe, expect, it } from 'vitest'
import { inkBox, particleCount, samplePoints, sceneState, type ImageLike } from '@/components/hero/particles'

// Синтетическая «растеризация»: прямоугольник чернил 30x10 в точке (12, 7) на холсте 64x32.
function rectImage(): ImageLike {
  const width = 64, height = 32
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 7; y < 17; y++) for (let x = 12; x < 42; x++) data[(y * width + x) * 4 + 3] = 255
  return { data, width, height }
}

// Детерминированный генератор, чтобы тест не зависел от Math.random.
function seeded(seed = 1) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

describe('inkBox', () => {
  it('находит рамку закрашенных пикселей', () => {
    expect(inkBox(rectImage())).toEqual({ x0: 12, y0: 7, w: 30, h: 10, n: 300 })
  })
  it('пустой холст даёт null', () => {
    expect(inkBox({ data: new Uint8ClampedArray(16), width: 2, height: 2 })).toBeNull()
  })
})

describe('samplePoints', () => {
  it('возвращает ровно count*3 чисел', () => {
    expect(samplePoints(rectImage(), 500, seeded()).length).toBe(1500)
  })
  it('все точки внутри габаритов текста: u, v в [0, 1], z в [-1, 1]', () => {
    const pts = samplePoints(rectImage(), 2000, seeded(7))
    for (let i = 0; i < pts.length; i += 3) {
      expect(pts[i]).toBeGreaterThanOrEqual(0)
      expect(pts[i]).toBeLessThanOrEqual(1)
      expect(pts[i + 1]).toBeGreaterThanOrEqual(0)
      expect(pts[i + 1]).toBeLessThanOrEqual(1)
      expect(Math.abs(pts[i + 2])).toBeLessThanOrEqual(1)
    }
  })
  it('точки берутся только из чернил: на L-образной фигуре пустой угол остаётся пустым', () => {
    const width = 20, height = 20
    const data = new Uint8ClampedArray(width * height * 4)
    // L: левая колонка 0..4 по всей высоте и нижняя полоса 15..19 по всей ширине
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) if (x < 5 || y >= 15) data[(y * width + x) * 4 + 3] = 255
    const pts = samplePoints({ data, width, height }, 3000, seeded(3))
    for (let i = 0; i < pts.length; i += 3) expect(pts[i] > 0.25 && pts[i + 1] < 0.75).toBe(false)
  })
  it('без чернил бросает ошибку', () => {
    expect(() => samplePoints({ data: new Uint8ClampedArray(16), width: 2, height: 2 }, 10)).toThrow()
  })
})

describe('particleCount', () => {
  it('на 390 частиц меньше, чем на 1440', () => {
    expect(particleCount(390)).toBeLessThan(particleCount(1440))
    expect(particleCount(1440)).toBe(11000)
    expect(particleCount(820)).toBe(7500)
    expect(particleCount(390)).toBe(4200)
  })
})

describe('sceneState', () => {
  it('hero → cloud → hidden → reassemble по прогрессу якорей', () => {
    expect(sceneState({ K: 0, P: 0, C: 0 })).toBe('hero')
    expect(sceneState({ K: 0.8, P: 0, C: 0 })).toBe('cloud')
    expect(sceneState({ K: 1, P: 0.9, C: 0 })).toBe('hidden')
    expect(sceneState({ K: 1, P: 1, C: 0.3 })).toBe('reassemble')
  })
})
