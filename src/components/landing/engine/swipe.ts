// Палец вбок по ленте двигает ту же вертикальную прокрутку, с инерцией. Сюда же горизонтальное колесо.
export function attachSwipe(el: HTMLElement, ratio: () => number, signal: AbortSignal) {
  let touch: { x: number; v: number; t: number; moved: number } | null = null
  let run = 0
  const by = (d: number) => scrollBy({ top: d, behavior: 'instant' })
  signal.addEventListener('abort', () => run++)

  el.addEventListener(
    'pointerdown',
    (e) => {
      run++
      if (e.pointerType === 'touch') touch = { x: e.clientX, v: 0, t: e.timeStamp, moved: 0 }
    },
    { signal },
  )
  el.addEventListener(
    'pointermove',
    (e) => {
      if (!touch || e.pointerType !== 'touch') return
      const d = touch.x - e.clientX
      const dt = Math.max(1, e.timeStamp - touch.t)
      touch.x = e.clientX
      touch.t = e.timeStamp
      touch.moved += Math.abs(d)
      touch.v = touch.v * 0.6 + (d / dt) * 0.4
      by(d * ratio())
    },
    { signal },
  )
  el.addEventListener(
    'pointerup',
    () => {
      if (!touch) return
      let v = touch.v * 16
      const id = ++run
      const moved = touch.moved > 12
      touch = null
      // после перелистывания палец не должен «нажать» кнопку под ним
      if (moved) {
        const stop = (e: Event) => {
          e.preventDefault()
          e.stopPropagation()
        }
        el.addEventListener('click', stop, { capture: true, once: true })
        setTimeout(() => el.removeEventListener('click', stop, true), 60)
      }
      const glide = () => {
        if (id !== run || Math.abs(v) < 0.4) return
        by(v * ratio())
        v *= 0.95
        requestAnimationFrame(glide)
      }
      glide()
    },
    { signal },
  )
  el.addEventListener('pointercancel', () => (touch = null), { signal })
  el.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      by(e.deltaX)
    },
    { passive: false, signal },
  )
}
