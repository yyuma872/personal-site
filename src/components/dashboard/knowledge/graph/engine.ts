// Холст графа: раскладка d3-force, отрисовка Canvas 2D, мышь и касания. React сюда только передаёт данные и выделение.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'
import { degrees, type EdgeKind, type GraphEdge, type GraphNode } from '@/lib/kb-graph'

type Node = GraphNode & SimulationNodeDatum & { r: number; x: number; y: number }
type Link = SimulationLinkDatum<Node> & { kind: EdgeKind; source: Node; target: Node }
export type Highlight = { selected: string | null; center: string | null; matches: Set<string> | null }

const MIN_K = 0.12
const MAX_K = 4
const DISTANCE: Record<EdgeKind, number> = { link: 70, tree: 48, tag: 62 }
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export function createGraph(canvas: HTMLCanvasElement, on: { open: (n: GraphNode) => void; select: (id: string | null) => void }) {
  const ctx = canvas.getContext('2d')!
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let nodes: Node[] = []
  let links: Link[] = []
  let byId = new Map<string, Node>()
  let near = new Map<string, Set<string>>()
  let order: Node[] = [] // по убыванию числа связей: подписи важных узлов ставятся первыми
  let hl: Highlight = { selected: null, center: null, matches: null }
  let hover: string | null = null
  const view = { k: 1, x: 0, y: 0 }
  let width = 0
  let height = 0
  let frame = 0
  let touched = false // человек сам двигал вид: автоподгонка больше не нужна
  let follow: string | null = null // узел, за которым едет камера (найденный поиском)
  let palette = readPalette()
  const labelWidth = new Map<string, number>()

  const link = forceLink<Node, Link>().id((n) => n.id).distance((l) => DISTANCE[l.kind])
  const pullX = forceX<Node>(0)
  const pullY = forceY<Node>(0)
  // По короткой стороне холста тянем сильнее: раскладка повторяет его форму.
  const shape = () => {
    const tall = height > width
    pullX.strength(tall ? 0.085 : 0.05)
    pullY.strength(tall ? 0.05 : 0.085)
  }
  const sim = forceSimulation<Node>()
    .force('link', link)
    .force('charge', forceManyBody<Node>().strength(-150).distanceMax(420))
    .force('x', pullX)
    .force('y', pullY)
    .force('collide', forceCollide<Node>((n) => n.r + 4))
    .alphaDecay(0.035)
    .stop()

  function readPalette() {
    const css = getComputedStyle(canvas)
    const v = (name: string) => css.getPropertyValue(name).trim()
    return { ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'), line: v('--line-strong'), accent: v('--accent-text'), bg: v('--bg'), font: css.fontFamily, tag: (c: string) => v(`--tag-${c}`) }
  }

  const running = () => sim.alpha() >= sim.alphaMin() || sim.alphaTarget() > 0
  const settle = () => {
    while (running()) sim.tick()
  }

  function request() {
    // После destroy поздний колбэк (шрифты загрузились) цикл не заводит.
    if (frame || document.hidden || off.signal.aborted) return
    canvas.dataset.running = '1' // «0» значит, что картинка на месте: это читают тесты
    frame = requestAnimationFrame(step)
  }
  function step() {
    frame = 0
    const moving = running()
    if (moving) sim.tick()
    if (!touched) fit()
    let easing = false
    const target = follow ? byId.get(follow) : null
    if (target) {
      const dx = width / 2 - target.x * view.k - view.x
      const dy = height / 2 - target.y * view.k - view.y
      const part = reduced.matches ? 1 : 0.22
      view.x += dx * part
      view.y += dy * part
      easing = Math.abs(dx) + Math.abs(dy) > 0.5
    }
    draw()
    canvas.dataset.running = running() || easing ? '1' : '0'
    if (running() || easing) request()
  }

  function fit() {
    if (!nodes.length || !width) return
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const n of nodes) {
      x0 = Math.min(x0, n.x - n.r)
      y0 = Math.min(y0, n.y - n.r)
      x1 = Math.max(x1, n.x + n.r)
      y1 = Math.max(y1, n.y + n.r)
    }
    view.k = clamp(Math.min((width - 64) / (x1 - x0), (height - 72) / (y1 - y0)), MIN_K, 1.5)
    view.x = width / 2 - ((x0 + x1) / 2) * view.k
    view.y = height / 2 - ((y0 + y1) / 2) * view.k
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const { k, x, y } = view
    const focus = hover ?? hl.selected
    const lit = focus ? new Set([focus, ...(near.get(focus) ?? []), ...(hl.matches ?? [])]) : hl.matches
    const focal = focus ?? hl.center
    const px = (n: Node) => n.x * k + x
    const py = (n: Node) => n.y * k + y

    // Рёбра пачками по стилю: один путь на стиль.
    const passes: [string, number, number[], (l: Link) => boolean][] = []
    const active = (l: Link) => l.source.id === focal || l.target.id === focal
    for (const kind of ['link', 'tree', 'tag'] as const) {
      const color = kind === 'link' ? palette.ink3 : palette.line
      const dash = kind === 'tree' ? [3, 4] : []
      passes.push([color, focus ? 0.18 : kind === 'link' ? 0.75 : 1, dash, (l) => l.kind === kind && !active(l)])
      passes.push([palette.accent, 0.9, dash, (l) => l.kind === kind && active(l)])
    }
    ctx.lineWidth = 1
    for (const [color, alpha, dash, pick] of passes) {
      ctx.beginPath()
      for (const l of links) {
        if (!pick(l)) continue
        ctx.moveTo(px(l.source), py(l.source))
        ctx.lineTo(px(l.target), py(l.target))
      }
      ctx.strokeStyle = color
      ctx.globalAlpha = alpha
      ctx.setLineDash(dash)
      ctx.stroke()
    }
    ctx.setLineDash([])

    const zoom = clamp(k, 0.45, 1.6) // узлы растут медленнее расстояний
    for (const n of nodes) {
      const X = px(n), Y = py(n), r = n.r * zoom
      if (X < -r || Y < -r || X > width + r || Y > height + r) continue
      ctx.globalAlpha = lit && !lit.has(n.id) && n.id !== focal ? 0.2 : 1
      const main = n.id === focal
      ctx.beginPath()
      if (n.kind === 'folder') ctx.roundRect(X - r, Y - r, r * 2, r * 2, r * 0.45)
      else ctx.arc(X, Y, r, 0, Math.PI * 2)
      if (n.kind === 'tag' || n.kind === 'secret') {
        // Тег — кольцо своего цвета, защищённая запись — пустой серый круг с точкой.
        ctx.fillStyle = palette.bg
        ctx.fill()
        ctx.lineWidth = 2
        ctx.strokeStyle = main ? palette.accent : n.kind === 'tag' ? palette.tag(n.color!) : palette.ink2
        ctx.stroke()
        if (n.kind === 'secret') {
          ctx.beginPath()
          ctx.arc(X, Y, r * 0.3, 0, Math.PI * 2)
          ctx.fillStyle = ctx.strokeStyle
          ctx.fill()
        }
      } else {
        ctx.fillStyle = main ? palette.accent : n.kind === 'folder' ? palette.ink : palette.ink2
        ctx.fill()
      }
      if (main) {
        ctx.beginPath()
        ctx.arc(X, Y, r + 5, 0, Math.PI * 2)
        ctx.lineWidth = 1.5
        ctx.strokeStyle = palette.accent
        ctx.stroke()
      }
    }

    // Подписи проявляются при приближении; у выделенного и его соседей видны всегда. Наезжающие пропускаются.
    // В большом графе подписи ждут большего приближения: иначе это сплошной текст.
    const base = clamp((k - (nodes.length > 120 ? 0.85 : 0.45)) / 0.3, 0, 1)
    ctx.font = `500 12px ${palette.font}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.lineJoin = 'round'
    const taken: [number, number, number, number][] = []
    const strong = order.filter((n) => n.id === focal || lit?.has(n.id))
    for (const n of [...strong, ...(base > 0 ? order.filter((n) => !strong.includes(n)) : [])]) {
      const isStrong = n.id === focal || !!lit?.has(n.id)
      const alpha = isStrong ? 1 : lit ? base * 0.2 : base
      if (!alpha) continue
      const X = px(n), Y = py(n) + n.r * zoom + 7
      if (X < -80 || Y < -20 || X > width + 80 || Y > height) continue
      const text = n.label.length > 28 ? `${n.label.slice(0, 27)}…` : n.label
      let w = labelWidth.get(text)
      if (w === undefined) labelWidth.set(text, (w = ctx.measureText(text).width))
      const box: [number, number, number, number] = [X - w / 2 - 3, Y - 2, X + w / 2 + 3, Y + 14]
      if (n.id !== focal && taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue
      taken.push(box)
      ctx.globalAlpha = alpha
      ctx.lineWidth = 3
      ctx.strokeStyle = palette.bg
      ctx.strokeText(text, X, Y)
      ctx.fillStyle = isStrong || n.kind === 'folder' ? palette.ink : palette.ink2
      ctx.fillText(text, X, Y)
    }
    ctx.globalAlpha = 1
  }

  function zoomAt(factor: number, cx = width / 2, cy = height / 2) {
    const k = clamp(view.k * factor, MIN_K, MAX_K)
    view.x = cx - ((cx - view.x) / view.k) * k
    view.y = cy - ((cy - view.y) / view.k) * k
    view.k = k
    touched = true
    follow = null
    request()
  }

  const at = (e: { clientX: number; clientY: number }) => {
    const r = canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const hit = (p: { x: number; y: number }, touch: boolean): Node | null => {
    let best: Node | null = null
    let dist = Infinity
    const zoom = clamp(view.k, 0.45, 1.6)
    for (const n of nodes) {
      const d = Math.hypot(n.x * view.k + view.x - p.x, n.y * view.k + view.y - p.y)
      if (d < dist && d <= Math.max(n.r * zoom + 4, touch ? 22 : 9)) {
        best = n
        dist = d
      }
    }
    return best
  }

  const pointers = new Map<number, { x: number; y: number }>()
  let press: { x: number; y: number; node: Node | null; moved: boolean } | null = null
  const pinch = () => {
    const [a, b] = [...pointers.values()]
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
  const drop = () => {
    const n = press?.node
    if (n && press!.moved) n.fx = n.fy = null
    sim.alphaTarget(0)
    press = null
  }

  const off = new AbortController()
  const { signal } = off
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    const p = at(e)
    pointers.set(e.pointerId, p)
    if (pointers.size === 1) press = { ...p, node: hit(p, e.pointerType !== 'mouse'), moved: false }
    else drop() // второй палец: щипок, а не перетаскивание
  }, { signal })
  canvas.addEventListener('pointermove', (e) => {
    const p = at(e)
    const prev = pointers.get(e.pointerId)
    if (!prev) {
      if (e.pointerType !== 'mouse') return
      const id = hit(p, false)?.id ?? null
      canvas.style.cursor = id ? 'pointer' : 'grab'
      if (id !== hover) {
        hover = id
        request()
      }
      return
    }
    if (pointers.size > 1) {
      const before = pinch()
      pointers.set(e.pointerId, p)
      const after = pinch()
      view.x += after.x - before.x
      view.y += after.y - before.y
      zoomAt(after.d / before.d, after.x, after.y)
      return
    }
    pointers.set(e.pointerId, p)
    if (!press) return
    if (!press.moved && Math.hypot(p.x - press.x, p.y - press.y) < (e.pointerType === 'mouse' ? 4 : 9)) return
    press.moved = true
    touched = true
    follow = null
    const n = press.node
    if (n) {
      n.fx = (p.x - view.x) / view.k
      n.fy = (p.y - view.y) / view.k
      if (reduced.matches) {
        n.x = n.fx
        n.y = n.fy
      } else {
        sim.alphaTarget(0.2)
        if (sim.alpha() < 0.2) sim.alpha(0.2)
      }
    } else {
      view.x += p.x - prev.x
      view.y += p.y - prev.y
      canvas.style.cursor = 'grabbing'
    }
    request()
  }, { signal })
  const up = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return
    const tap = press && !press.moved && e.type === 'pointerup' ? press : null
    drop()
    canvas.style.cursor = 'grab'
    request()
    if (!tap) return
    // Мышь: нажатие открывает. Палец: первое касание выделяет и показывает соседей, второе открывает.
    if (tap.node && (e.pointerType === 'mouse' || hl.selected === tap.node.id)) on.open(tap.node)
    else on.select(tap.node?.id ?? null)
  }
  canvas.addEventListener('pointerup', up, { signal })
  canvas.addEventListener('pointercancel', up, { signal })
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' || !hover) return
    hover = null
    request()
  }, { signal })
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    // ctrlKey — щипок тачпада, у него мелкие шаги.
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
    const p = at(e)
    zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y)
  }, { signal, passive: false })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return request()
    cancelAnimationFrame(frame)
    frame = 0
  }, { signal })

  const resize = new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    width = r.width
    height = r.height
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    shape()
    if (!touched) fit()
    draw()
  })
  resize.observe(canvas)
  const repaint = () => {
    palette = readPalette()
    labelWidth.clear()
    request()
  }
  const theme = new MutationObserver(repaint)
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  void document.fonts.ready.then(repaint)

  return {
    setData(next: GraphNode[], edges: GraphEdge[]) {
      const degree = degrees(edges)
      if (!width) ({ width, height } = canvas.getBoundingClientRect())
      shape()
      // Уже разложенные узлы остаются на местах.
      nodes = next.map((n) => ({ ...byId.get(n.id), ...n, r: Math.min(16, 4 + 2 * Math.sqrt(degree.get(n.id) ?? 0)) }) as Node)
      const fresh = nodes.every((n) => n.x === undefined)
      byId = new Map(nodes.map((n) => [n.id, n]))
      order = [...nodes].sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0))
      near = new Map(nodes.map((n) => [n.id, new Set<string>()]))
      for (const e of edges) {
        near.get(e.source)?.add(e.target)
        near.get(e.target)?.add(e.source)
      }
      links = edges.map((e) => ({ kind: e.kind, source: byId.get(e.source)!, target: byId.get(e.target)! }))
      sim.nodes(nodes)
      link.links(links)
      sim.alpha(fresh ? 1 : 0.5)
      touched = false
      if (hover && !byId.has(hover)) hover = null
      if (reduced.matches) settle()
      // Первые шаги без показа: раскладка не «взрывается» из точки на глазах.
      else if (fresh) sim.tick(40)
      canvas.dataset.running = running() ? '1' : '0'
      request()
    },
    setHighlight(next: Highlight) {
      if (next.selected !== hl.selected && !next.selected) follow = null
      hl = next
      request()
    },
    /** Показать найденный узел крупно и по центру. */
    focus(id: string) {
      follow = id
      touched = true
      view.k = Math.max(view.k, 1.2)
      request()
    },
    refit() {
      touched = false
      follow = null
      request()
    },
    zoom: (factor: number) => zoomAt(factor),
    destroy() {
      off.abort()
      resize.disconnect()
      theme.disconnect()
      sim.stop()
      cancelAnimationFrame(frame)
    },
  }
}
