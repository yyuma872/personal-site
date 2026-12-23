import { clamp } from './math'

export type SidewaysLayout = {
  viewW: number
  ratio: number // пикселей прокрутки на пиксель движения вбок
  sag: number // выгиб края планеты
  intro: number // откуда въезжает лента
  introScroll: number // сколько прокрутки занимает въезд
  run: number // сколько лента идёт влево после въезда
}

export function sidewaysLayout({ viewW, pinH, trackW }: { viewW: number; pinH: number; trackW: number }): SidewaysLayout {
  const ratio = viewW <= 820 ? 1.25 : 1
  const sag = pinH * 0.0925
  const intro = viewW + sag + Math.min(330, viewW * 0.45)
  return { viewW, ratio, sag, intro, introScroll: Math.round(intro * ratio), run: Math.max(0, trackW - viewW) }
}

// Куда должна встать лента при прокрутке y от начала блока работ.
export function sidewaysGoal(l: SidewaysLayout, y: number): number {
  if (y < l.introScroll) return l.intro * (1 - clamp(y / l.introScroll))
  return -clamp((y - l.introScroll) / (l.run * l.ratio || 1)) * l.run
}

// Поворот карточки по расстоянию от центра экрана. null — далеко за экраном, не трогаем.
export function cardTilt(x: number, left: number, width: number, viewW: number): { u: number; transform: string } | null {
  const offset = (x + left + width / 2 - viewW / 2) / (viewW * 0.5 + width * 0.5)
  const away = Math.abs(offset)
  if (away > 1.35) return null
  const k = Math.sign(offset) * Math.max(0, away - 0.16)
  const transform = k
    ? `perspective(1500px) translate3d(0,${(k > 0 ? k * k * 70 : 0).toFixed(1)}px,0) rotateY(${(-k * 20).toFixed(2)}deg) scale(${(1 - Math.abs(k) * 0.1).toFixed(3)})`
    : 'none'
  return { u: k, transform }
}
