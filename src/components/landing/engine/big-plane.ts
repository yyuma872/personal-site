import { fitCanvas } from './canvas'
import { clamp, mix } from './math'
import { shadeFaces, tone, triangle, VERTICES, type Vec, type VertexName } from './paper-plane'
import type { World } from './world'

// Большой самолётик у формы: покачивается, следит за курсором, улетает после отправки и возвращается.
// Путь следа: дуга с петлёй, которую самолётик оставляет за собой.
const TRAIL = 'M-330 215 C -215 235 -105 190 -88 112 C -76 50 -160 40 -168 100 C -176 165 -60 130 0 0'

export function createBigPlane(canvas: HTMLCanvasElement, pad: HTMLElement, world: World) {
  const way = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  way.setAttribute('d', TRAIL)
  const wayLength = way.getTotalLength()
  let flying = 0
  let tx = 0
  let ty = 0

  function launch() {
    if (!world.calm) flying = performance.now()
  }

  function draw(t: number) {
    const [g, width, height] = fitCanvas(canvas)
    g.clearRect(0, 0, width, height)
    const b = canvas.getBoundingClientRect()
    const q = pad.getBoundingClientRect()
    const ox = q.left - b.left
    const oy = q.top - b.top
    const w = Math.min(q.width, q.height * 1.75)
    const h = q.height
    const S = Math.min(w * 0.19, h * 0.27)
    const T = world.calm ? 0 : t / 1000
    const { pointer } = world
    tx += ((pointer.on ? clamp((pointer.x - b.left - ox - w / 2) / width, -1, 1) : 0) - tx) * 0.05
    ty += ((pointer.on ? clamp((pointer.y - b.top - oy - h / 2) / height, -1, 1) : 0) - ty) * 0.05

    const e = flying ? (t - flying) / 1700 : 0
    const px0 = ox + w * 0.58
    const py0 = oy + h * 0.4
    let ex = 0
    let ey = 0
    let roll = 0
    let scale = 1
    if (flying) {
      if (e < 1) {
        // замах назад и вылет вправо вверх
        const back = Math.sin(clamp(e / 0.28) * Math.PI) * 0.5 * +(e < 0.28)
        const f = clamp((e - 0.2) / 0.8) ** 2.2
        ex = -back * S + f * (width - px0 + S * 3.5)
        ey = back * S * 0.35 - f * (py0 + S * 2) * 0.72
        roll = -f * 1.1
        scale = 1 + f * 0.35
      } else {
        // возвращение слева
        const f = 1 - (1 - clamp((e - 1.5) / 1.2)) ** 3
        ex = -(1 - f) * (px0 + S * 4)
        ey = (1 - f) * S * 1.6
        roll = (1 - f) * 0.5
        if (e > 2.8) flying = 0
      }
    }
    const cx = px0 + ex
    const cy = py0 + ey + Math.sin(T * 1.25) * S * 0.09

    const yaw = 0.62 + Math.sin(T * 0.7) * 0.06 - tx * 0.3
    const pitch = 0.5 + Math.sin(T * 0.9 + 1) * 0.05 + ty * 0.25
    const ro = 0.4 + Math.sin(T * 1.25 + 0.6) * 0.09 - roll * 0.5 + tx * 0.2
    const spin = 0.2 + Math.sin(T * 1.25 + 1.4) * 0.035
    const rotate = ([x, y, z]: Vec): Vec => {
      let a = y * Math.cos(ro) - z * Math.sin(ro)
      let c = y * Math.sin(ro) + z * Math.cos(ro)
      y = a
      z = c
      a = x * Math.cos(yaw) + z * Math.sin(yaw)
      c = -x * Math.sin(yaw) + z * Math.cos(yaw)
      x = a
      z = c
      a = y * Math.cos(pitch) - z * Math.sin(pitch)
      c = y * Math.sin(pitch) + z * Math.cos(pitch)
      y = a
      z = c
      return [x * Math.cos(spin) - y * Math.sin(spin), x * Math.sin(spin) + y * Math.cos(spin), z]
    }
    const rotated = {} as Record<VertexName, Vec>
    const screen = {} as Record<VertexName, [number, number]>
    for (const name of Object.keys(VERTICES) as VertexName[]) {
      const r = rotate(VERTICES[name])
      const f = (S * scale * 1.12 * 9) / (9 - r[2])
      rotated[name] = r
      screen[name] = [cx + r[0] * f, cy - r[1] * f]
    }

    // след из квадратиков тянется от хвоста
    if (!flying || e < 1 || e > 2.6) {
      const out = flying ? (e < 1 ? clamp(1 - e * 1.5) : clamp((e - 2.6) * 5)) : 1
      const N = 48
      const [qx, qy] = screen.kb
      g.fillStyle = '#fff'
      for (let i = 0; i < N; i++) {
        const u = (i + ((T * 1.6) % 1)) / N
        const p = way.getPointAtLength(wayLength * (1 - u))
        const z = mix(1, 0.4, u) * Math.max(3, S * 0.055)
        g.globalAlpha = out * Math.min(1, u * 9) * (1 - u) ** 0.8 * 0.95
        g.fillRect(qx - ex * u + (p.x * S) / 100 - z / 2, qy - ey * u + (p.y * S) / 100 + Math.sin(T * 1.25 - u * 5) * S * 0.05 - z / 2, z, z)
      }
      g.globalAlpha = 1
    }

    const faces = shadeFaces(rotated)
    g.save()
    g.shadowColor = 'rgba(4,10,110,.5)'
    const ratio = Math.min(devicePixelRatio || 1, 2)
    g.shadowBlur = S * 0.5 * ratio
    g.shadowOffsetY = S * 0.42 * ratio
    g.fillStyle = '#dfe5ff'
    g.beginPath()
    for (const name of ['n', 'tl', 'l', 'k', 'r', 'tr'] as const) g.lineTo(...screen[name])
    g.fill()
    g.restore()
    g.lineJoin = 'round'
    for (const { names, index, shade } of faces) {
      const [a, b2, c] = names.map((n) => screen[n])
      const base = index < 2 ? 0.05 + shade * 0.42 : -0.1 + shade * 1.12 + (index === 2 || index === 4 ? -0.05 : 0)
      const gradient = g.createLinearGradient(a[0], a[1], (b2[0] + c[0]) / 2, (b2[1] + c[1]) / 2)
      gradient.addColorStop(0, `rgb(${tone(base + 0.1)})`)
      gradient.addColorStop(1, `rgb(${tone(base - 0.14)})`)
      triangle(g, a, b2, c)
      g.fillStyle = g.strokeStyle = gradient
      g.lineWidth = 0.9
      g.fill()
      g.stroke()
    }
  }

  return { canvas, launch, draw }
}
