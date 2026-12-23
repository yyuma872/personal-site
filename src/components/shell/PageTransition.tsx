'use client'

import { useEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { BAYER } from '@/components/landing/engine/math'
import { memory } from '@/components/pages/engine/memory'

const PUBLIC = /^\/(ru|en)(\/|$)/
const HALF = 380

// Переход между публичными страницами: экран закрывается и открывается синими квадратами.
// Только по клику на ссылку: назад и вперёд браузера, прокрутка и фокус остаются за Next.
export function PageTransition() {
  const router = useRouter()
  const pathname = usePathname()
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef(pathname)
  const clicked = useRef(false)
  const reveal = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (current.current === pathname) return
    memory.from = current.current
    current.current = pathname
    reveal.current?.()
    if (!clicked.current) return
    clicked.current = false
    // как в макете: после перехода фокус на заголовке новой страницы
    const title = document.querySelector<HTMLElement>('.pub h1')
    if (title) {
      title.tabIndex = -1
      title.focus({ preventScroll: true })
    }
  }, [pathname])

  useEffect(() => {
    const el = canvas.current!
    let frame = 0
    let stuck = 0

    const stop = () => {
      cancelAnimationFrame(frame)
      clearTimeout(stuck)
      el.hidden = true
      reveal.current = null
    }

    function wipe(go: () => void) {
      stop()
      const phone = innerWidth <= 820
      const side = phone ? 26 : 44
      const w = Math.ceil(innerWidth / side)
      const h = Math.ceil(innerHeight / side)
      el.width = w
      el.height = h
      el.hidden = false
      const g = el.getContext('2d')!
      let start = performance.now()
      let gone = false
      let open = false

      const paint = (q: number, covering: boolean) => {
        g.clearRect(0, 0, w, h)
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const d = ((x / w) * 0.5 + (1 - y / h) * 0.5) * 0.62 + (BAYER[(y & 3) * 4 + (x & 3)] / 16) * 0.38
            if (covering ? d < q * 1.02 : d > q) {
              g.fillStyle = (x * 7 + y * 3) % 5 ? '#1B34FF' : '#0E1EB4'
              g.fillRect(x, y, 1, 1)
            }
          }
        }
      }
      const tick = (t: number) => {
        const e = (t - start) / HALF
        if (!open) {
          if (e < 1) paint(e, true)
          else {
            paint(-0.25, false)
            if (!gone) {
              gone = true
              go()
              // страница не пришла (нет сети, ошибка): не держим экран закрытым
              stuck = window.setTimeout(() => reveal.current?.(), 4000)
            }
          }
          frame = requestAnimationFrame(tick)
          return
        }
        paint(e - 0.25, false)
        if (e < 1.25) frame = requestAnimationFrame(tick)
        else stop()
      }
      reveal.current = () => {
        if (open) return
        open = true
        clearTimeout(stuck)
        start = performance.now()
      }
      frame = requestAnimationFrame(tick)
    }

    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || link.target || link.hasAttribute('download')) return
      const url = new URL(link.href)
      if (url.origin !== location.origin || !PUBLIC.test(url.pathname) || url.pathname.replace(/\/$/, '') === location.pathname.replace(/\/$/, '')) return
      clicked.current = true
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
      // Ссылка Next видит defaultPrevented и не переходит сама: переход будет под закрытым экраном.
      e.preventDefault()
      const href = url.pathname + url.search + url.hash
      router.prefetch(href)
      wipe(() => router.push(href))
    }
    addEventListener('click', click, { capture: true })
    addEventListener('popstate', stop)
    return () => {
      removeEventListener('click', click, { capture: true })
      removeEventListener('popstate', stop)
      stop()
    }
  }, [router])

  return <canvas id="wipe" ref={canvas} hidden aria-hidden="true" />
}
