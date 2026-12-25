import { fitCanvas } from './canvas'
import { createJet } from './jet'
import type { Box } from './jet-path'
import { clamp, createRandom, mix, smooth } from './math'
import { repel } from './pointer'
import { raster, SHAPES, type Cell } from './shapes'
import type { World } from './world'

// Сцена: DEPLOY из квадратиков, купол «Оставить заявку», рассвет и три фигуры «Сайты», «Боты», «Mini Apps».
type Figure = { cell: number; points: Cell[] }
type Particle = { delay: number; angle: number; radius: number }
type Star = [x: number, y: number, size: number, phase: number]

function word(width: number, height: number, family: string): Figure {
  const phone = width <= 820
  const cell = phone ? Math.max(3.4, width / 96) : Math.max(6, width / 190)
  const cols = Math.floor((phone ? width * 0.94 : Math.min(width * 0.92, width - 256)) / cell)
  const setup = (g: CanvasRenderingContext2D, size: number) => {
    g.font = `900 ${size}px ${family}`
    try {
      g.fontStretch = 'ultra-expanded'
      g.letterSpacing = `${size * 0.01}px`
    } catch {}
  }
  const measure = document.createElement('canvas').getContext('2d')!
  measure.canvas.width = cols
  setup(measure, 100)
  const size = ((100 * cols) / measure.measureText('DEPLOY').width) * 0.985
  const rows = Math.ceil(size * 0.76)
  const cells = raster(cols, rows, (g) => {
    setup(g, size)
    g.textBaseline = 'alphabetic'
    g.textAlign = 'center'
    g.fillText('DEPLOY', cols / 2, rows - 1)
  })
  const x0 = (width - cols * cell) / 2
  const y0 = height * 0.36 - (rows * cell) / 2
  return { cell, points: cells.map(([x, y, a]) => [x0 + x * cell, y0 + y * cell, a]) }
}

function figure(index: number, width: number, height: number): Figure {
  const s = SHAPES[index]
  const phone = width <= 820
  const cell = Math.min((width * (phone ? 0.86 : 0.56)) / s.cols, (height * (phone ? 0.5 : 0.6)) / s.rows)
  const x0 = (width - s.cols * cell) / 2
  const y0 = height * (phone ? 0.5 : 0.46) - (s.rows * cell) / 2
  return { cell, points: raster(s.cols, s.rows, s.paint).map(([x, y, a]) => [x0 + x * cell, y0 + y * cell, a]) }
}

const hold = (f: number) => smooth(clamp((f - 0.34) / 0.56))

export function createScene(root: HTMLElement, world: World, family: string) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  const canvas = $<HTMLCanvasElement>('#px')
  const stage = $('#stage')
  const pin = $('#pin')
  const flood = $('#flood')
  const gate = $('#gate')
  const gateText = gate.firstElementChild as HTMLElement
  const hero = $('#hero')
  const disc = $('#disc')
  const acts = [...root.querySelectorAll<HTMLElement>('.act')]
  const jet = createJet(world)

  let figures: Figure[] = []
  let count = 0
  let particles: Particle[] = []
  let stars: Star[] = []
  let wordBox: Box = { left: 0, right: 0, top: 0, bottom: 0 }

  function build() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width) return
    const random = createRandom(7)
    figures = [word(width, height, family), figure(0, width, height), figure(1, width, height), figure(2, width, height)]
    for (const f of figures) {
      for (let i = f.points.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[f.points[i], f.points[j]] = [f.points[j], f.points[i]]
      }
    }
    count = Math.max(...figures.map((f) => f.points.length))
    particles = Array.from({ length: count }, () => ({ delay: random(), angle: random() * 6.28, radius: 0.4 + random() }))
    stars = Array.from({ length: width < 820 ? 26 : 54 }, () => [random() * width, random() * height, 1 + random() * 3.4, random() * 6.28])
    wordBox = { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 }
    for (const [x, y] of figures[0].points) {
      wordBox = { left: Math.min(wordBox.left, x), right: Math.max(wordBox.right, x), top: Math.min(wordBox.top, y), bottom: Math.max(wordBox.bottom, y) }
    }
    stage.dataset.particles = String(count)
    draw(performance.now())
  }

  // Ход сцены по прокрутке. intro — сколько прокрутки в конце блока занято въездом ленты.
  function place(intro: number) {
    const rect = stage.getBoundingClientRect()
    const length = stage.offsetHeight - pin.offsetHeight - intro
    world.progress = clamp(-rect.top / length) * 3.12
    const phone = innerWidth <= 820
    world.pan = world.calm ? +(world.progress > 2.6) : clamp((world.progress - (phone ? 2.38 : 2.24)) / (phone ? 0.5 : 0.7))
  }

  function draw(t: number) {
    const [g, width, height] = fitCanvas(canvas)
    if (!figures.length) return
    g.clearRect(0, 0, width, height)
    const q = world.progress
    const pan = world.pan
    const i = Math.min(2, Math.floor(q))
    const f = q >= 3 ? 1 : hold(q - i)
    const A = figures[i]
    const B = figures[i + 1]
    const k = smooth(clamp((q - 0.12) / 0.62))

    // Рассвет: синий растёт за куполом и за диском планеты, планета уходит вниз. Купол гаснет, только когда синий стал шире него.
    const radius = k * Math.hypot(width / 2, height * 0.8) * 1.06
    const gateAlpha = 1 - clamp((radius - 134) / 90)
    world.flood = radius
    flood.style.clipPath = `circle(${radius}px at 50% calc(74svh + 18px))`
    flood.style.setProperty('--g', String(clamp((k - 0.55) / 0.4)))
    hero.style.opacity = String(1 - clamp((q - 0.04) / 0.14))
    gateText.style.opacity = String(1 - clamp((q - 0.06) / 0.14))
    gate.style.opacity = String(gateAlpha)
    gate.style.visibility = gateAlpha > 0.01 ? 'visible' : 'hidden'
    gate.style.pointerEvents = q > 0.12 ? 'none' : ''
    disc.style.translate = `0 ${k * 42}vh`
    acts.forEach((act, n) => {
      const o = n === 2 ? +(pan > 0) : clamp((q - n - 0.76) / 0.13) * (n === 1 ? +(pan < 1) : clamp((n + 1.46 - q) / 0.12))
      act.style.translate = n === 1 ? `${-pan * 114}vw 0` : n === 2 ? `${(1 - pan) * 114}vw 0` : ''
      act.style.opacity = String(o)
      act.style.visibility = o > 0.01 ? 'visible' : 'hidden'
      ;(act.firstElementChild as HTMLElement).style.translate = n === 2 ? '' : `0 ${(1 - (n === 1 && pan > 0 ? 1 : o)) * 40}px`
    })

    g.fillStyle = '#fff'
    for (const [x, y, size, phase] of stars) {
      g.globalAlpha = 0.35 + 0.45 * Math.sin(t / 900 + phase) ** 2
      g.fillRect((x - pan * width * 0.25 * size + width * 4) % width, (y - (q * height * 0.16 * size) / 3 + height * 4) % height, size, size)
    }

    jet.step(t, width, height, wordBox)
    const flight = jet.state
    if (flight.on && !flight.front) jet.draw(g, width, height)

    for (const pass of [1, 0.62]) {
      g.globalAlpha = pass
      for (let n = 0; n < count; n++) {
        const a = A.points[n % A.points.length]
        const b = B.points[n % B.points.length]
        const e = particles[n]
        const m = i === 2 ? smooth(clamp(pan * 1.75 - 0.12 - e.delay * 0.5)) : smooth(clamp(f * 1.7 - e.delay * 0.7))
        if ((m < 0.5 ? a[2] : b[2]) !== pass) continue
        const arc = Math.sin(m * Math.PI) * width * 0.09 * e.radius
        let x = (i === 2 ? mix(a[0] - pan * width, b[0] + (1 - pan) * width, m) : mix(a[0], b[0], m)) + Math.cos(e.angle) * arc * (i === 2 ? 0.5 : 1)
        let y = mix(a[1], b[1], m) + Math.sin(e.angle) * arc * 0.8
        let size = mix(A.cell, B.cell, m) * 0.8
        if (!world.calm && i === 0 && m === 0) size *= 1 + 0.1 * Math.sin(t / 700 + a[0] * 0.012 + a[1] * 0.02)
        if (i === 0 && flight.on && !world.calm) {
          const [dx, dy] = jet.gust(n, count, x, y, e.radius)
          x += dx
          y += dy
        }
        const [dx, dy] = repel(world.pointer, x, y, world.pointer.x, world.pointer.y, 13000, 46)
        g.fillRect(x + dx, y + dy, size, size)
      }
    }
    g.globalAlpha = 1
    if (flight.on && flight.front) jet.draw(g, width, height)
  }

  return { canvas, stage, build, place, draw }
}
