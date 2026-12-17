'use client'

import { useEffect, useState } from 'react'

// На телефоне капсула стоит внизу. Когда кнопка заказа в контенте (main [data-order]) заходит
// в нижнюю зону экрана, капсула уходит, чтобы не перекрывать CTA, и возвращается, когда кнопка ушла.
export const CAPSULE_ZONE = 88 // капсула 56px + отступ 16px + запас
const PHONE = '(max-width: 640px)'

type Box = Pick<DOMRect, 'top' | 'bottom' | 'height'>

export function isTucked(rects: Box[], viewportH: number, zone = CAPSULE_ZONE): boolean {
  return rects.some((r) => r.height > 0 && r.bottom > viewportH - zone && r.top < viewportH)
}

export function useCapsuleTuck(): boolean {
  const [tucked, setTucked] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(PHONE)
    let raf = 0
    const check = () => {
      raf = 0
      const rects = [...document.querySelectorAll('main [data-order]')].map((el) => el.getBoundingClientRect())
      setTucked(mq.matches && isTucked(rects, window.innerHeight))
    }
    const req = () => {
      if (!raf) raf = requestAnimationFrame(check)
    }
    req()
    window.addEventListener('scroll', req, { passive: true })
    window.addEventListener('resize', req)
    mq.addEventListener('change', req)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', req)
      window.removeEventListener('resize', req)
      mq.removeEventListener('change', req)
    }
  }, [])
  return tucked
}
