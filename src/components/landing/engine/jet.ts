import { buildJetPath, jetPointAt, type Box, type JetPath } from './jet-path'
import { clamp, mix } from './math'
import { shadeFaces, tone, triangle, VERTICES, type Vec, type VertexName } from './paper-plane'
import type { World } from './world'

// Маленький самолётик: кружит над DEPLOY и неровно пролетает сквозь буквы, расталкивая квадратики.
const TILT = 0.62

export function createJet(world: World) {
  let path: JetPath | null = null
  let key = ''
  let spring: Float32Array | null = null
  let last = 0
  // Положение, скорость и направление на текущем кадре.
  const s = { x: 0, y: 0, vx: 0, vy: 0, on: false, front: false, d: 0, off: 0, away: 0, tx: 0, ty: 0, nx: 0, ny: 0, time: 0, dt: 0 }

  function step(t: number, width: number, height: number, word: Box) {
    s.on = false
    const away = clamp((world.progress - 0.03) / 0.42)
    if (away >= 1) return
    const next = [width, height, word.top | 0].join()
    if (next !== key || !path) {
      key = next
      path = buildJetPath(width, height, word)
    }
    const period = path.phone ? 17 : 21
    const time = world.calm ? 1.2 : t / 1000
    const d = path.total * (time / period) + path.total * 0.012 * Math.sin(time * 1.7)
    const e = path.total * 0.004
    const p = jetPointAt(path, d)
    const before = jetPointAt(path, d - e)
    const after = jetPointAt(path, d + e)
    const ahead = jetPointAt(path, d + path.total * 0.035)
    const off = away * away
    const dt = Math.max(8, Math.min(50, t - last)) / 1000
    last = t
    const x = p[0] + off * width * 0.8
    const y = p[1] - off * height * 0.35
    s.vx = (x - s.x) / dt
    s.vy = (y - s.y) / dt
    if (Math.hypot(s.vx, s.vy) > 900) s.vx = s.vy = 0
    Object.assign(s, {
      x, y, d, off, away,
      tx: after[0] - before[0], ty: after[1] - before[1],
      nx: ahead[0] - p[0], ny: ahead[1] - p[1],
      on: true, front: p[2] > 10.2 || p[2] < 6.4, time, dt,
    })
  }

  function draw(g: CanvasRenderingContext2D, width: number, height: number) {
    if (!path) return
    const { phone, midY } = path
    const T = s.time
    const size = phone ? 14 : 21
    const { cos, sin } = Math
    const vx = s.tx
    const vz = s.ty / sin(TILT)
    const wx = s.nx
    const wz = s.ny / sin(TILT)
    const turn = Math.atan2(vx * wz - vz * wx, vx * wx + vz * wz)
    const yaw = Math.atan2(-vz, vx) + 0.1 * sin(T * 4.3)
    const bank = clamp(turn * 1.15, -0.85, 0.85) + 0.16 * sin(T * 3.1)
    const climb = 0.16 * sin(T * 2.3) + s.off * 0.4
    const depth = 1 + ((s.y - midY) / height) * 0.55

    // След из квадратиков
    g.fillStyle = '#fff'
    for (let i = 0; i < 22; i++) {
      const b = jetPointAt(path, s.d - size * 2 - i * (phone ? 7 : 11))
      const u = i / 22
      const side = mix(phone ? 2.4 : 3, 1.2, u)
      g.globalAlpha = (1 - u) ** 1.4 * 0.8 * (1 - s.away)
      g.fillRect(b[0] + s.off * width * 0.8 * (1 - u * 0.6) - side / 2, b[1] - s.off * height * 0.35 * (1 - u * 0.6) - side / 2 + sin(T * 3 - i * 0.5) * 1.4, side, side)
    }
    g.globalAlpha = 1

    const rotate = ([x, y, z]: Vec): Vec => {
      let a = y * cos(bank) - z * sin(bank)
      let c = y * sin(bank) + z * cos(bank)
      y = a
      z = c
      a = x * cos(climb) - y * sin(climb)
      c = x * sin(climb) + y * cos(climb)
      x = a
      y = c
      a = x * cos(yaw) + z * sin(yaw)
      c = -x * sin(yaw) + z * cos(yaw)
      x = a
      z = c
      return [x, y * cos(TILT) - z * sin(TILT), y * sin(TILT) + z * cos(TILT)]
    }
    const rotated = {} as Record<VertexName, Vec>
    const screen = {} as Record<VertexName, [number, number]>
    for (const name of Object.keys(VERTICES) as VertexName[]) {
      const r = rotate(VERTICES[name])
      rotated[name] = r
      screen[name] = [s.x + r[0] * size * depth, s.y - r[1] * size * depth]
    }
    g.lineJoin = 'round'
    for (const { names, index, shade } of shadeFaces(rotated)) {
      const [a, b, c] = names.map((n) => screen[n])
      const color = `rgb(${tone(index < 2 ? 0.05 + shade * 0.42 : 0.12 + shade * 0.95)})`
      triangle(g, a, b, c)
      g.fillStyle = g.strokeStyle = color
      g.lineWidth = 0.6
      g.fill()
      g.stroke()
    }
    g.fillStyle = '#fff'
  }

  // Квадратик на пружине: самолётик толкает его вперёд и в стороны, потом он возвращается.
  // Возвращает смещение [dx, dy] частицы n из count.
  function gust(n: number, count: number, x: number, y: number, random: number): [number, number] {
    if (!spring || spring.length !== count * 4) spring = new Float32Array(count * 4)
    const k = spring
    const i = n * 4
    const dt = s.dt
    const phone = path?.phone
    const radius = phone ? 30 : 58
    const dx = x + k[i] - s.x
    const dy = y + k[i + 1] - s.y
    const dd = dx * dx + dy * dy
    if (dd < radius * radius) {
      const l = Math.sqrt(dd) || 1
      const p = 1 - l / radius
      const e = 0.6 + (random % 1) * 0.8
      const force = (phone ? 1500 : 2600) * p * e
      k[i + 2] += ((dx / l) * force + s.vx * 9 * p * e) * dt
      k[i + 3] += ((dy / l) * force + s.vy * 9 * p * e) * dt
    }
    const stiffness = 20 + Math.abs(random % 1) * 16
    k[i + 2] += (-k[i] * stiffness - k[i + 2] * 4.6) * dt
    k[i + 3] += (-k[i + 1] * stiffness - k[i + 3] * 4.6) * dt
    k[i] += k[i + 2] * dt
    k[i + 1] += k[i + 3] * dt
    return [k[i], k[i + 1]]
  }

  return { state: s, step, draw, gust }
}
