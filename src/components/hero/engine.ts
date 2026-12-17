// Облако частиц: слово DEPLOY из тысяч лаймовых точек (three.js Points, свой шейдер). Перенос из design/mockups/01-home.html.
// Рендер на GPU (один WebGL2-контекст, gl.POINTS), физика на CPU: пружина к цели, отталкивание от курсора или пальца.
// Цель частицы зависит от скролла: слово в hero → тихое облако за «Обо мне» и «Собираю продукт» → гаснет у работ →
// поднимается снизу и собирается в DEPLOY у блока заказа. Якоря секций: [data-scene-anchor="about|works|order"].
// Пауза: вкладка скрыта или облако погасло. Цвета: токены --particle-near / --particle-far текущей темы.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Camera, Color, DynamicDrawUsage, NormalBlending, Points, Scene,
  ShaderMaterial, Vector2, WebGLRenderer,
} from 'three'
import { clamp01, easeOut, lerp, particleCount, particleSize, samplePoints, sceneState, smooth, type ImageLike, type SceneState } from './particles'
import { setSceneState } from './scene-state'

const LS = -0.035 // letter-spacing wordmark, em
const RASTER_FS = 160

type Line = { fx: number; fw: number; fh: number; fcy: number }
type Rect = { x: number; w: number; cy: number; h: number }

// Растеризация слова на offscreen canvas тем же шрифтом, что у wordmark. Метрики рамки чернил — в долях ширины строки (advance),
// чтобы потом перевести их в координаты строки в DOM.
function rasterizeWord(text: string, family: string): { img: ImageLike; line: Line } {
  const fs = RASTER_FS
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('нет 2d-контекста')
  const setFont = () => {
    ctx.font = `800 ${fs}px ${family}`
    ctx.letterSpacing = `${LS * fs}px`
  }
  setFont()
  const adv = ctx.measureText(text).width
  c.width = Math.ceil(adv + fs * 0.6)
  c.height = Math.ceil(fs * 1.5)
  setFont() // смена размера canvas сбрасывает состояние контекста
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, fs * 0.3, c.height / 2)
  const img = ctx.getImageData(0, 0, c.width, c.height)
  // Рамка чернил: первый и последний закрашенные столбцы и строки.
  let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] < 128) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  const w = x1 - x0 + 1, h = y1 - y0 + 1
  return { img, line: { fx: (x0 - fs * 0.3) / adv, fw: w / adv, fh: h / adv, fcy: (y0 + h / 2 - c.height / 2) / adv } }
}

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())

function readPalette() {
  const d = document.documentElement, cs = getComputedStyle(d)
  return {
    near: cs.getPropertyValue('--particle-near').trim() || '#E4FF8A',
    far: cs.getPropertyValue('--particle-far').trim() || '#8DB80F',
    additive: d.dataset.theme !== 'light',
    alpha: 0.95,
  }
}

// Прогресс якоря как у motion useScroll с offset [start <from>, start <to>] (доли высоты окна).
function anchorProgress(name: string, from: number, to: number, vh: number) {
  const el = document.querySelector(`[data-scene-anchor="${name}"]`)
  if (!el) return 0
  const top = el.getBoundingClientRect().top
  return clamp01((from * vh - top) / ((from - to) * vh))
}

const VERTEX = /* glsl */ `
  attribute float aSize; attribute float aSeed; attribute float aShade;
  uniform vec2 uRes; uniform float uDpr, uTime, uTw;
  varying float vA; varying float vZ;
  void main() {
    gl_Position = vec4(position.x / uRes.x * 2.0 - 1.0, 1.0 - position.y / uRes.y * 2.0, 0.0, 1.0);
    float z = position.z;
    gl_PointSize = aSize * (1.0 + 0.4 * z) * uDpr;
    float tw = 0.72 + 0.28 * sin(uTime * (0.9 + aSeed * 2.4) + aSeed * 41.0);
    vA = mix(1.0, tw, uTw) * aShade * (0.78 + 0.22 * z);
    vZ = z;
  }`
const FRAGMENT = /* glsl */ `
  uniform vec3 uNear, uFar; uniform float uAlpha, uSoft;
  varying float vA; varying float vZ;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = dot(q, q);
    if (d > 1.0) discard;
    float m = uSoft > 0.5 ? exp(-d * 1.7) : smoothstep(1.0, 0.55, d);
    gl_FragColor = vec4(mix(uFar, uNear, vZ * 0.5 + 0.5), m * vA * uAlpha);
  }`

export type ParticlesHandle = { dispose(): void }

// null — WebGL2 недоступен (three 0.187 работает только на WebGL2): тогда остаётся текстовый wordmark.
export async function createParticles(host: HTMLElement, { reduce }: { reduce: boolean }): Promise<ParticlesHandle | null> {
  const wordEl = document.querySelector<HTMLElement>('[data-brand] .wm-line')
  if (!wordEl) return null
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  // Проверяем контекст сами: иначе three пишет console.error перед исключением.
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' })
  if (!gl) return null

  const family = getComputedStyle(wordEl).fontFamily
  await document.fonts.load(`800 100px ${family}`).catch(() => [])
  await document.fonts.ready

  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: false, alpha: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x000000, 0)
  host.appendChild(canvas)
  const scene = new Scene()
  const camera = new Camera() // вершинный шейдер сам переводит пиксели экрана в clip space
  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  const mat = new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      uRes: { value: new Vector2(1, 1) }, uDpr: { value: dpr }, uTime: { value: 0 }, uTw: { value: reduce ? 0 : 1 },
      uAlpha: { value: 0 }, uSoft: { value: 1 }, uNear: { value: new Color() }, uFar: { value: new Color() },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  })
  let pal = readPalette()
  function setTheme() {
    pal = readPalette()
    mat.uniforms.uNear.value.set(pal.near)
    mat.uniforms.uFar.value.set(pal.far)
    mat.uniforms.uSoft.value = pal.additive ? 1 : 0
    mat.blending = pal.additive ? AdditiveBlending : NormalBlending
    mat.needsUpdate = true
    request()
  }

  // Данные частиц. Пересобираются при смене ширины (число частиц).
  const text = wordEl.textContent ?? ''
  const { img, line } = rasterizeWord(text, family)
  let N = 0, key = 0
  let geo: BufferGeometry | null = null, points: Points | null = null
  let P = {
    u: new Float32Array(0), v: new Float32Array(0), z: new Float32Array(0), gx: new Float32Array(0), gy: new Float32Array(0),
    seed: new Float32Array(0), delay: new Float32Array(0), stag: new Float32Array(0), kk: new Float32Array(0),
    x: new Float32Array(0), y: new Float32Array(0), vx: new Float32Array(0), vy: new Float32Array(0), tx: new Float32Array(0), ty: new Float32Array(0),
  }
  function build() {
    const n = particleCount(window.innerWidth)
    if (n === key) return
    key = n
    N = n
    const f32 = () => new Float32Array(N)
    P = { u: f32(), v: f32(), z: f32(), gx: f32(), gy: f32(), seed: f32(), delay: f32(), stag: f32(), kk: f32(), x: f32(), y: f32(), vx: f32(), vy: f32(), tx: f32(), ty: f32() }
    const pts = samplePoints(img, N)
    const pos = new Float32Array(N * 3), size = f32(), shade = f32()
    const base = particleSize(window.innerWidth)
    for (let i = 0; i < N; i++) {
      P.u[i] = pts[i * 3]
      P.v[i] = pts[i * 3 + 1]
      P.z[i] = pts[i * 3 + 2]
      P.gx[i] = Math.max(-2.6, Math.min(2.6, gauss()))
      P.gy[i] = Math.max(-2.6, Math.min(2.6, gauss()))
      P.seed[i] = Math.random()
      P.delay[i] = 0.42 * P.u[i] + 0.28 * Math.random()
      P.stag[i] = Math.random()
      P.kk[i] = 0.055 + 0.04 * Math.random()
      size[i] = base * (0.55 + 0.9 * Math.random() ** 2)
      // Низ букв тише верха, как маска у плоского wordmark.
      shade[i] = 1 - 0.42 * smooth((P.v[i] - 0.34) / 0.66)
      P.x[i] = -1e4
      P.y[i] = -1e4
    }
    if (points && geo) {
      scene.remove(points)
      geo.dispose()
    }
    geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage))
    geo.setAttribute('aSize', new BufferAttribute(size, 1))
    geo.setAttribute('aSeed', new BufferAttribute(P.seed, 1))
    geo.setAttribute('aShade', new BufferAttribute(shade, 1))
    points = new Points(geo, mat)
    points.frustumCulled = false
    scene.add(points)
    host.dataset.count = String(N)
    fresh = true
  }

  // Рамка чернил строки в DOM по метрикам offscreen canvas, отмасштабированным к ширине строки.
  const rectOf = (sel: string): Rect | null => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + line.fx * r.width, w: line.fw * r.width, cy: r.top + r.height / 2 + line.fcy * r.width, h: line.fh * r.width }
  }

  // Курсор и палец.
  const ptr = { x: -1e4, y: -1e4 }
  const off = () => { ptr.x = -1e4; ptr.y = -1e4 }
  const onPtr = (e: PointerEvent) => { ptr.x = e.clientX; ptr.y = e.clientY }
  const onTouch = (e: TouchEvent) => { const t = e.touches[0]; if (t) { ptr.x = t.clientX; ptr.y = t.clientY } }
  const onOut = (e: MouseEvent) => { if (!e.relatedTarget) off() }
  if (!reduce) {
    window.addEventListener('pointermove', onPtr, { passive: true })
    window.addEventListener('pointerdown', onPtr, { passive: true })
    window.addEventListener('touchstart', onTouch, { passive: true })
    window.addEventListener('touchmove', onTouch, { passive: true })
    window.addEventListener('touchend', off, { passive: true })
    document.addEventListener('mouseout', onOut)
  }

  let vw = 1, vh = 1
  function resize() {
    vw = window.innerWidth
    vh = window.innerHeight
    renderer.setPixelRatio(dpr)
    renderer.setSize(vw, vh, false)
    mat.uniforms.uRes.value.set(vw, vh)
    build()
    request()
  }

  let t0 = 0, last = 0, raf = 0, pending = 0, fresh = true, alpha = 0, paused = false, introDone = reduce, state: SceneState | '' = ''
  const st = { K: 0, P: 0, C: 0 }
  const container = host.closest<HTMLElement>('[data-scene-state]')

  function step(now: number) {
    if (!t0) { t0 = now; last = now }
    const t = (now - t0) / 1000
    const f = Math.min((now - last) / (1000 / 60), 4)
    last = now

    const a = anchorProgress('about', 1, 0, vh), p = anchorProgress('works', 0.6, 0.1, vh), c = anchorProgress('order', 1, 0, vh)
    const K = smooth(a), PP = smooth(p), CR = clamp01((c - 0.42) / 0.5), CC = smooth(CR)
    const intro = reduce ? 1 : easeOut(t / 0.6)
    alpha = Math.max((1 - 0.74 * K) * (1 - PP), CC) * intro
    st.K = K; st.P = PP; st.C = CC
    const s = sceneState(st)
    if (s !== state) {
      state = s
      if (container) container.dataset.sceneState = s
      setSceneState(s)
    }
    paused = alpha < 0.004
    if (paused && !fresh) return // облако погасло (у работ): ни физики, ни отрисовки

    const hr = rectOf('[data-brand] .wm-line')
    if (!hr || !geo) return
    const cr = rectOf('[data-cta-word] .wm-line') ?? hr
    const narrow = vw < 641
    // Облако: эллипс за текстом «Обо мне» и «Собираю продукт», медленно вращается и дышит.
    const cx0 = vw * (narrow ? 0.5 : 0.6), cy0 = vh * (narrow ? 0.55 : 0.52)
    const sx = vw * (narrow ? 0.36 : 0.24), sy = vh * (narrow ? 0.24 : 0.26)
    const ang = reduce ? 0 : t * 0.045, ca = Math.cos(ang), sa = Math.sin(ang)
    const interact = reduce ? 0 : Math.max((1 - K) * (1 - PP), CC)
    const R = narrow ? 64 : Math.min(150, Math.max(90, vw * 0.075))
    const R2 = R * R, push = narrow ? 16 : 26
    const pos = geo.attributes.position.array as Float32Array
    let done = 0
    // Длинный кадр (f до 4) режем на подшаги ≤ 1 кадра 60 Гц: иначе пружина неустойчива и слово разлетается.
    const steps = Math.ceil(f), h = f / Math.max(1, steps), damp = Math.pow(0.84, h)

    for (let i = 0; i < N; i++) {
      const zi = P.z[i]
      // облако
      const gx = P.gx[i] * (1 + 0.25 * zi), gy = P.gy[i] * (1 + 0.25 * zi)
      const ox = gx * ca - gy * sa, oy = gx * sa + gy * ca
      const drift = reduce ? 0 : Math.sin(t * 0.35 + P.seed[i] * 12) * 14
      const cx = cx0 + ox * sx + drift, cy = cy0 + oy * sy + drift * 0.6
      // слово в hero (с лёгким дыханием поверхности)
      const br = reduce ? 0 : Math.sin(t * 1.1 + P.seed[i] * 9 + P.u[i] * 6) * 0.7 * (zi + 1)
      let hx = hr.x + P.u[i] * hr.w, hy = hr.cy + (P.v[i] - 0.5) * hr.h + br
      let tx: number, ty: number
      if (reduce) {
        // Без разлёта: слово стоит на месте, у заказа — второе слово.
        if (CR > 0) { tx = cr.x + P.u[i] * cr.w; ty = cr.cy + (P.v[i] - 0.5) * cr.h }
        else { tx = hx; ty = hy }
      } else {
        const e = easeOut((t - P.delay[i]) / 1.15)
        if (e >= 1) done++
        hx = lerp(cx, hx, e); hy = lerp(cy, hy, e)
        if (CC > 0) {
          const ci = smooth(CR * 1.5 - P.stag[i] * 0.5)
          tx = lerp(cx, cr.x + P.u[i] * cr.w, ci)
          ty = lerp(cy + vh, cr.cy + (P.v[i] - 0.5) * cr.h + br, ci)
        } else {
          const ki = smooth(a * 1.6 - P.stag[i] * 0.6)
          tx = lerp(hx, cx, ki)
          ty = lerp(hy, cy + vh * PP, ki)
        }
      }
      P.tx[i] = tx; P.ty[i] = ty
      let x = P.x[i], y = P.y[i]
      if (reduce || fresh) {
        x = reduce ? tx : cx; y = reduce ? ty : cy; P.vx[i] = 0; P.vy[i] = 0
      } else {
        let vx = P.vx[i], vy = P.vy[i]
        const k = P.kk[i]
        for (let s = 0; s < steps; s++) {
          if (interact > 0.01) {
            const dx = x - ptr.x, dy = y - ptr.y, d2 = dx * dx + dy * dy
            if (d2 < R2) {
              const d = Math.sqrt(d2) + 0.001, q = 1 - d / R
              const fo = q * Math.sqrt(q) * push * interact * (0.7 + 0.3 * zi) * h
              vx += (dx / d) * fo; vy += (dy / d) * fo
            }
          }
          vx += (tx - x) * k * h; vy += (ty - y) * k * h
          vx *= damp; vy *= damp
          x += vx * h; y += vy * h
        }
        P.vx[i] = vx; P.vy[i] = vy
      }
      P.x[i] = x; P.y[i] = y
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = zi
    }
    fresh = false
    if (!introDone && done === N) introDone = true
    geo.attributes.position.needsUpdate = true
    mat.uniforms.uTime.value = reduce ? 0 : t
    mat.uniforms.uAlpha.value = alpha * pal.alpha
    renderer.render(scene, camera)
    host.dataset.gl = 'ok'
  }

  // Цикл: без reduced motion — постоянно (мерцание, пружина); с reduced — только по событию (скролл, размер, тема).
  function loop(now: number) { raf = requestAnimationFrame(loop); step(now) }
  function start() { if (!reduce && !raf && !document.hidden) raf = requestAnimationFrame(loop) }
  function stop() { cancelAnimationFrame(raf); raf = 0 }
  function request() {
    if (!reduce || pending) return
    pending = requestAnimationFrame((now) => { pending = 0; step(now) })
  }
  const onVis = () => (document.hidden ? stop() : start())
  document.addEventListener('visibilitychange', onVis)
  window.addEventListener('scroll', request, { passive: true })
  window.addEventListener('resize', resize)
  const themeObs = new MutationObserver(setTheme)
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

  setTheme()
  resize()
  document.documentElement.dataset.particles = 'on'
  start()
  request()

  // Для e2e и design/checks: состояние, рамка облака, снимок буфера позиций.
  // Только в сборке с NEXT_PUBLIC_E2E=1 (Playwright ставит её в webServer.env); в продакшене window.__particles нет.
  const api = {
    get count() { return N },
    state: () => ({ alpha, paused, introDone, reduce, scene: state, ...st }),
    snapshot: () => Array.from((geo?.attributes.position.array as Float32Array | undefined)?.subarray(0, 600) ?? []),
    bbox(lo = 0.02) {
      const xs: number[] = [], ys: number[] = []
      for (let i = 0; i < N; i++) if (P.x[i] > -1e3) { xs.push(P.x[i]); ys.push(P.y[i]) }
      xs.sort((m, n) => m - n); ys.sort((m, n) => m - n)
      const at = (arr: number[], q: number) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))]
      return { left: at(xs, lo), right: at(xs, 1 - lo), top: at(ys, lo), bottom: at(ys, 1 - lo) }
    },
  }
  const w = window as unknown as { __particles?: typeof api }
  if (process.env.NEXT_PUBLIC_E2E === '1') w.__particles = api

  return {
    dispose() {
      stop()
      cancelAnimationFrame(pending)
      window.removeEventListener('pointermove', onPtr)
      window.removeEventListener('pointerdown', onPtr)
      window.removeEventListener('touchstart', onTouch)
      window.removeEventListener('touchmove', onTouch)
      window.removeEventListener('touchend', off)
      document.removeEventListener('mouseout', onOut)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('scroll', request)
      window.removeEventListener('resize', resize)
      themeObs.disconnect()
      geo?.dispose()
      mat.dispose()
      renderer.dispose()
      renderer.forceContextLoss() // отдать контекст браузеру сразу, а не при сборке мусора
      canvas.remove()
      delete document.documentElement.dataset.particles
      if (w.__particles === api) delete w.__particles
    },
  }
}
