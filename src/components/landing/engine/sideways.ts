import { cardTilt, sidewaysGoal, sidewaysLayout, type SidewaysLayout } from './sideways-math'
import { clamp } from './math'
import type { World } from './world'

// Прокрутка вбок: после «Ботов» страница идёт горизонтально до конца работ.
export function createSideways(root: HTMLElement, world: World, signal: AbortSignal) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!
  const stage = $('#stage')
  const pin = $('#pin')
  const block = $('#wk')
  const hrun = $('#hrun')
  const hpin = $('#hpin')
  const track = $('#trk')
  const planet = $('#world')
  const limb = $('#limb')
  const dust = $('#dust')
  const bar = $('#hbar')
  const anchor = $('#works')
  const items = [...track.children] as HTMLElement[]

  let geo: SidewaysLayout | null = null
  let boxes: { el: HTMLElement; left: number; width: number }[] = []
  let top = 0
  let x = 0
  let previous = 0

  function layout() {
    if (world.calm) {
      root.classList.add('flat')
      return
    }
    geo = sidewaysLayout({ viewW: document.documentElement.clientWidth, pinH: hpin.offsetHeight, trackW: track.offsetWidth })
    const { introScroll, run, ratio, sag } = geo
    stage.style.height = `calc(520vh + ${introScroll}px)`
    block.style.marginTop = `-${pin.offsetHeight + introScroll}px`
    hrun.style.height = `${hpin.offsetHeight + introScroll + run * ratio}px`
    anchor.style.top = `${introScroll}px`
    boxes = items.map((el) => ({ el, left: el.offsetLeft, width: el.offsetWidth }))
    top = block.getBoundingClientRect().top + scrollY
    limb.style.width = `${420 + sag}px`
    limb.style.left = `${-420 - sag}px`
  }

  function update(t: number) {
    if (world.calm || !geo) return
    const { viewW, introScroll, run, ratio, sag } = geo
    const y = scrollY - top
    const near = y > -innerHeight && y < introScroll + run * ratio + innerHeight * 1.5
    hpin.style.visibility = y > -2 ? 'visible' : 'hidden'
    if (!near) {
      previous = 0
      pin.style.transform = ''
      return
    }
    const goal = sidewaysGoal(geo, y)
    const dt = previous ? Math.min(60, t - previous) : 1e4
    previous = t
    x += (goal - x) * (1 - Math.exp(-dt / 110))
    if (Math.abs(goal - x) < 0.3) x = goal
    track.style.transform = `translate3d(${x}px,0,0)`
    planet.style.transform = `translate3d(${Math.max(0, x)}px,0,0)`
    limb.style.transform = `translate3d(${x}px,0,0)`
    limb.style.visibility = x > -sag - 430 ? 'visible' : 'hidden'
    dust.style.transform = `translate3d(${Math.max(-viewW * 0.9, x * 0.12)}px,0,0)`
    pin.style.transform = x < viewW ? `translate3d(${-(viewW - Math.max(0, x)) * 0.34}px,0,0)` : ''
    for (const box of boxes) {
      const tilt = cardTilt(x, box.left, box.width, viewW)
      if (!tilt) continue
      box.el.style.setProperty('--u', tilt.u.toFixed(3))
      if (box.el.classList.contains('b')) box.el.style.transform = tilt.transform
    }
    const done = clamp(-x / (run || 1))
    bar.style.opacity = x < viewW * 0.3 ? '1' : '0'
    ;(bar.firstElementChild as HTMLElement).style.clipPath = `inset(0 ${100 - (Math.round(done * 24) / 24) * 100}% 0 0)`
  }

  // Карточка, получившая фокус с клавиатуры, выезжает в центр.
  track.addEventListener(
    'focusin',
    (e) => {
      const target = e.target as HTMLElement
      if (world.calm || !geo || !target.matches(':focus-visible')) return
      const box = boxes.find((b) => b.el.contains(target))
      if (box) scrollTo({ top: top + geo.introScroll + clamp(box.left + box.width / 2 - geo.viewW / 2, 0, geo.run) * geo.ratio, behavior: 'instant' })
    },
    { signal },
  )

  function reset() {
    for (const el of [stage, pin, track, planet, limb, dust, hrun, block, hpin, anchor, bar]) el.removeAttribute('style')
    for (const el of items) el.removeAttribute('style')
    root.classList.remove('flat')
  }

  return { hpin, layout, update, reset, intro: () => geo?.introScroll ?? 0, ratio: () => geo?.ratio ?? 1 }
}
