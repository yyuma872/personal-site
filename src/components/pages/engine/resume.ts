import { fitCanvas } from '@/components/landing/engine/canvas'
import { clamp } from '@/components/landing/engine/math'
import { ORBIT } from '@/content/resume'
import type { Init } from './stage'

// Стек вращается вокруг планеты: ближняя сторона орбиты проходит перед ней, дальняя за ней.
// Углы подписей подобраны расчётом, чтобы они не сталкивались: значения и скорость из макета.
const ANGLES = [0.99, 2.93, 4.03, 0.29, 4.68, 1.51, 5.29, 2.13, 6.02, 3.56, 0.9, 2.59]
const TILT = -0.2

export const initResume: Init = ({ world, find, all }) => {
  const system = find('.sys')!
  const ring = find<HTMLCanvasElement>('.ring')!
  const tags = all('.sys b').map((el, i) => ({ el, i, radius: Number(el.dataset.r) }))
  const jobs = all('.job')
  let speed = 0
  let lastY = scrollY
  let phase = 0
  let last = 0

  return (t) => {
    const rect = system.getBoundingClientRect()
    const dt = Math.min(60, t - last)
    last = t
    if (rect.bottom > -50 && rect.top < innerHeight + 50) {
      // прокрутка подталкивает вращение
      speed += (Math.abs(scrollY - lastY) * 0.00006 - speed) * 0.06
      lastY = scrollY
      if (!world.calm) phase += dt * (0.00011 + speed)
      const width = rect.width
      const height = rect.height
      const rx = width * (width < 520 ? 0.447 : 0.435)
      const ry = rx * (width < 520 ? 1.075 : 0.787)
      const c = Math.cos(TILT)
      const s = Math.sin(TILT)
      const [g] = fitCanvas(ring)
      g.clearRect(0, 0, width, height)
      for (const { radius } of ORBIT) {
        g.strokeStyle = 'rgba(255,255,255,.34)'
        g.lineWidth = 1
        g.setLineDash([3, 6])
        g.beginPath()
        g.ellipse(width / 2, height / 2, rx * radius, ry * radius, TILT, 0, 6.2832)
        g.stroke()
      }
      for (const tag of tags) {
        const a = ANGLES[tag.i] + phase
        const x = Math.cos(a) * rx * tag.radius
        const y = Math.sin(a) * ry * tag.radius
        const depth = Math.sin(a)
        const size = 0.86 + 0.2 * depth
        const half = tag.el.offsetWidth / 2
        const left = clamp(width / 2 + x * c - y * s, half * size + 2, width - half * size - 2)
        tag.el.style.transform = `translate(-50%,-50%) translate(${left.toFixed(1)}px,${(height / 2 + x * s + y * c).toFixed(1)}px) scale(${size.toFixed(3)})`
        tag.el.style.zIndex = depth > 0 ? '3' : '1'
        tag.el.style.opacity = (0.62 + 0.38 * (depth * 0.5 + 0.5)).toFixed(2)
      }
    }
    if (world.calm) return
    // карточка опыта уходит вглубь, когда на неё наезжает следующая
    jobs.forEach((job, i) => {
      const next = jobs[i + 1]
      if (!next) return
      const k = clamp(1 - (next.getBoundingClientRect().top - job.getBoundingClientRect().top) / job.offsetHeight)
      job.style.scale = (1 - k * 0.06).toFixed(3)
      job.style.filter = k > 0.02 ? `brightness(${(1 - k * 0.5).toFixed(2)})` : ''
    })
  }
}
