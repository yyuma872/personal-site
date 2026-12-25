import { describe, expect, it } from 'vitest'
import { buildJetPath, jetPointAt } from '@/components/landing/engine/jet-path'
import { cardTilt, sidewaysGoal, sidewaysLayout } from '@/components/landing/engine/sideways-math'

// Числа взяты из расчётов макета design/mockups/16-site.html.
describe('путь маленького самолётика', () => {
  const word = { left: 80, right: 1360, top: 200, bottom: 340 }
  const path = buildJetPath(1440, 900, word)

  it('замкнут: круг по длине возвращает в ту же точку', () => {
    const [x0, y0] = jetPointAt(path, 0)
    const [x1, y1] = jetPointAt(path, path.total)
    expect(x1).toBeCloseTo(x0, 6)
    expect(y1).toBeCloseTo(y0, 6)
    expect(jetPointAt(path, -10)).toEqual(jetPointAt(path, path.total - 10))
  })

  it('начинается в первой опорной точке петли и проходит сквозь слово', () => {
    // m = (34 + 200 - 40) / 2 = 97, h = max(24, (160 - 34) / 2) = 63, w = 1440 * 0.3
    const [x, y, leg] = jetPointAt(path, 0)
    expect(x).toBeCloseTo(720 - 0.65 * 432, 6)
    expect(y).toBeCloseTo(97 + 0.25 * 63, 6)
    expect(leg).toBe(0)
    const ys = path.points.map((p) => p[1])
    expect(Math.max(...ys)).toBeGreaterThan(word.top)
    expect(Math.min(...ys)).toBeLessThan(word.top - 30)
  })

  it('на телефоне отступы другие', () => {
    expect(buildJetPath(390, 760, { left: 12, right: 378, top: 240, bottom: 310 }).phone).toBe(true)
    expect(path.phone).toBe(false)
  })
})

describe('прокрутка вбок', () => {
  const desktop = sidewaysLayout({ viewW: 1440, pinH: 900, trackW: 4200 })

  it('на компьютере вход равен ширине экрана плюс выгиб и свечение', () => {
    expect(desktop.ratio).toBe(1)
    expect(desktop.sag).toBeCloseTo(900 * 0.0925, 6)
    expect(desktop.intro).toBeCloseTo(1440 + 900 * 0.0925 + 330, 6)
    expect(desktop.introScroll).toBe(Math.round(desktop.intro))
    expect(desktop.run).toBe(4200 - 1440)
  })

  it('на телефоне на пиксель движения уходит 1.25 пикселя прокрутки', () => {
    const phone = sidewaysLayout({ viewW: 390, pinH: 844, trackW: 3000 })
    expect(phone.ratio).toBe(1.25)
    expect(phone.introScroll).toBe(Math.round((390 + 844 * 0.0925 + 390 * 0.45) * 1.25))
  })

  it('сдвиг идёт от правого края через ноль до конца ленты', () => {
    expect(sidewaysGoal(desktop, -200)).toBe(desktop.intro)
    expect(sidewaysGoal(desktop, 0)).toBe(desktop.intro)
    expect(sidewaysGoal(desktop, desktop.introScroll)).toBeCloseTo(0, 6)
    expect(sidewaysGoal(desktop, desktop.introScroll + desktop.run * desktop.ratio)).toBe(-desktop.run)
    expect(sidewaysGoal(desktop, 1e6)).toBe(-desktop.run)
  })

  it('короткая лента не уезжает влево', () => {
    const l = sidewaysLayout({ viewW: 1440, pinH: 900, trackW: 1000 })
    expect(l.run).toBe(0)
    expect(sidewaysGoal(l, 1e6)).toBe(-0)
  })

  it('карточка у центра стоит ровно, у правого края повёрнута и опущена', () => {
    expect(cardTilt(0, 520, 400, 1440)).toEqual({ u: 0, transform: 'none' })
    const right = cardTilt(0, 1240, 400, 1440)!
    expect(right.u).toBeCloseTo(720 / 920 - 0.16, 6)
    expect(right.transform).toContain('rotateY(-12.45deg)')
    expect(cardTilt(0, 5000, 400, 1440)).toBeNull()
  })
})
