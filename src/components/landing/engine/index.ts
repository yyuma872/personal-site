import { createBigPlane } from './big-plane'
import { drawDither } from './dither'
import { trackPointer } from './pointer'
import { createPortrait } from './portrait'
import { createRelief } from './relief'
import { createScene } from './scene'
import { createSideways } from './sideways'
import { attachSwipe } from './swipe'
import type { World } from './world'

// Движок главной живёт вне React: один rAF-цикл, рисуется только то, что видно.
export function startLanding(root: HTMLElement, family: string) {
  const controller = new AbortController()
  const { signal } = controller
  const world: World = {
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    pointer: { x: -1e4, y: -1e4, on: 0, force: 0 },
    progress: 0,
    pan: 0,
    flood: 0,
  }
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!

  const scene = createScene(root, world, family)
  const sideways = createSideways(root, world, signal)
  const portrait = createPortrait($<HTMLCanvasElement>('#face'), world)
  const plane = createBigPlane($<HTMLCanvasElement>('#plane'), $('#pad'), world)
  const reliefs = [...root.querySelectorAll<HTMLCanvasElement>('.rel')].map((c, i) => createRelief(root, c, world, i))
  const dithers = [...root.querySelectorAll<HTMLCanvasElement>('.di')].map((canvas) => ({ canvas, mode: Number(canvas.dataset.m), on: false, done: false }))

  trackPointer(world.pointer, signal)
  attachSwipe(sideways.hpin, sideways.ratio, signal)

  const visible = { face: false, plane: false, stage: true }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const dither = dithers.find((d) => d.canvas === e.target)
      if (dither) dither.on = e.isIntersecting
      if (e.target === portrait.canvas) visible.face = e.isIntersecting
      if (e.target === plane.canvas) visible.plane = e.isIntersecting
      if (e.target === scene.stage) visible.stage = e.isIntersecting
    }
  })
  for (const el of [...dithers.map((d) => d.canvas), portrait.canvas, plane.canvas, scene.stage]) io.observe(el)
  const reliefObservers = reliefs.map((relief) => {
    const observer = new IntersectionObserver(([e]) => {
      relief.on = e.isIntersecting
      if (world.calm) relief.draw(2e4)
    })
    observer.observe(relief.canvas)
    return observer
  })

  // Переход на /#ask и кнопки меню должны попадать в раздел, а высоту страницы считает скрипт.
  let hash = location.hash.slice(1)
  const toHash = () => {
    if (hash) document.getElementById(hash)?.scrollIntoView({ behavior: 'instant' })
  }
  const stopHash = () => (hash = '')
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) addEventListener(type, stopHash, { passive: true, signal })

  const layout = () => {
    sideways.layout()
    toHash()
  }
  layout()
  let width = 0
  const widthObserver = new ResizeObserver(() => {
    if (document.documentElement.clientWidth === width) return
    width = document.documentElement.clientWidth
    layout()
  })
  widthObserver.observe(document.documentElement)
  document.fonts.ready.then(() => !signal.aborted && layout())

  let frame = 0
  let reliefAt = 0
  let ditherAt = 0
  let reliefPan = 0
  function loop(t: number) {
    sideways.update(t)
    world.pointer.force += (world.pointer.on - world.pointer.force) * 0.12
    if (visible.stage) {
      scene.place(sideways.intro())
      scene.draw(t)
    }
    if (t - ditherAt > (world.calm ? 1e9 : 66) || !ditherAt) {
      ditherAt = t
      for (const d of dithers) {
        if (!d.on && d.done) continue
        drawDither(d.canvas, d.mode, t)
        d.done = true
      }
    }
    if (t - reliefAt > (world.calm ? 1e9 : 70) || !reliefAt || (world.pan !== reliefPan && t - reliefAt > 32)) {
      reliefAt = t
      reliefPan = world.pan
      for (const r of reliefs) if (r.on && (r.index || world.flood > 1)) r.draw(t)
    }
    if (visible.face) portrait.draw(t)
    if (visible.plane) plane.draw(t)
    frame = requestAnimationFrame(loop)
  }

  const canvasObserver = new ResizeObserver(() => {
    scene.build()
    portrait.build()
  })
  canvasObserver.observe(scene.canvas)
  canvasObserver.observe(portrait.canvas)

  const resume = () => {
    cancelAnimationFrame(frame)
    frame = 0
    if (!document.hidden && root.dataset.live) frame = requestAnimationFrame(loop)
  }
  document.addEventListener('visibilitychange', resume, { signal })

  // Слово рисуется шрифтом на холсте: ждём его, но не дольше 2.5 с. Просим только сам шрифт:
  // в списке next/font есть запасной local('Arial'), и там, где Arial нет, load() отклоняется.
  const font = document.fonts.load(`900 40px ${family.split(',')[0]}`, 'DEPLOY').catch(() => {})
  Promise.race([font, new Promise((r) => setTimeout(r, 2500))]).then(() => {
    if (signal.aborted) return
    scene.build()
    portrait.build()
    root.dataset.live = 'on'
    resume()
  })

  return {
    launchPlane: plane.launch,
    destroy() {
      controller.abort()
      cancelAnimationFrame(frame)
      delete root.dataset.live
      io.disconnect()
      for (const o of reliefObservers) o.disconnect()
      widthObserver.disconnect()
      canvasObserver.disconnect()
      sideways.reset()
    },
  }
}
