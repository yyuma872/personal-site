'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { SIZES, type Tile, type WidgetId, type WidgetSize } from '@/lib/dashboard/layout'

// Жесты сетки, как в Пункте управления iOS: тянуть за уголок (размер), за блок (порядок), долгое нажатие (правка).
// Переезды соседей: FLIP. Замеры через offset*, они не видят transform и не сбиваются идущей анимацией.
const SPRING = 'cubic-bezier(.3,1.25,.4,1)'
const DIM: Record<WidgetSize, [number, number]> = { S: [1, 1], M: [2, 1], L: [2, 2] }
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Box = { x: number; y: number; w: number; h: number }
const box = (c: HTMLElement): Box => ({ x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight })
const cardOf = (c: HTMLElement) => c.firstElementChild as HTMLElement

// Ведение пальцем слушает window: перестановка узла в DOM снимает pointer capture.
function track(e: ReactPointerEvent, move: (ev: PointerEvent) => void, end: () => void) {
  const id = e.pointerId
  const m = (ev: PointerEvent) => ev.pointerId === id && move(ev)
  const u = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    removeEventListener('pointermove', m)
    removeEventListener('pointerup', u)
    removeEventListener('pointercancel', u)
    end()
  }
  addEventListener('pointermove', m)
  addEventListener('pointerup', u)
  addEventListener('pointercancel', u)
}

export function useTiles(initial: Tile[], startEditing: () => void) {
  const [tiles, setTiles] = useState(initial)
  const grid = useRef<HTMLDivElement>(null)
  const tilesRef = useRef(tiles)
  const snap = useRef<{ was: Map<HTMLElement, Box>; skip?: HTMLElement } | null>(null)
  const place = useRef<(() => void) | null>(null)
  const busy = useRef(false)

  const cells = () => [...(grid.current?.children ?? [])] as HTMLElement[]

  const change = (next: (t: Tile[]) => Tile[], skip?: HTMLElement) => {
    snap.current = { was: new Map(cells().map((c) => [c, box(c)])), skip }
    tilesRef.current = next(tilesRef.current)
    setTiles(tilesRef.current)
  }

  useLayoutEffect(() => {
    const s = snap.current
    snap.current = null
    if (s && !calm()) {
      for (const [c, from] of s.was) {
        if (c === s.skip || !c.isConnected) continue
        const to = box(c)
        const o = { duration: 420, easing: SPRING }
        if (from.x !== to.x || from.y !== to.y) c.animate([{ transform: `translate(${from.x - to.x}px,${from.y - to.y}px)` }, { transform: 'none' }], o)
        if (from.w !== to.w || from.h !== to.h) cardOf(c).animate([{ width: `${from.w}px`, height: `${from.h}px` }, { width: `${to.w}px`, height: `${to.h}px` }], o)
      }
    }
    place.current?.()
  }, [tiles])

  const setSize = (id: WidgetId, size: WidgetSize, skip?: HTMLElement) => {
    if (tilesRef.current.find((t) => t.id === id)?.size === size) return
    change((all) => all.map((t) => (t.id === id ? { id, size } : t)), skip)
    navigator.vibrate?.(8)
  }

  // Отпустили: блок доезжает пружиной от того места, где был под пальцем, в свою клетку.
  const release = (cell: HTMLElement, from: Keyframe) => {
    const card = cardOf(cell)
    place.current = null
    busy.current = false
    cell.classList.remove('is-sizing')
    card.style.cssText = ''
    if (!calm()) card.animate([from, { transform: 'none', width: `${cell.offsetWidth}px`, height: `${cell.offsetHeight}px` }], { duration: 460, easing: SPRING })
    setTimeout(() => !busy.current && cell.classList.remove('is-active'), 460)
  }

  const resize = (id: WidgetId, e: ReactPointerEvent<HTMLElement>) => {
    if (busy.current || e.button) return
    e.preventDefault()
    e.stopPropagation()
    const cell = e.currentTarget.closest<HTMLElement>('[data-widget]')!
    const card = cardOf(cell)
    const style = getComputedStyle(grid.current!)
    const gap = parseFloat(style.columnGap)
    const col = parseFloat(style.gridTemplateColumns)
    const row = parseFloat(style.gridAutoRows)
    const px = (s: WidgetSize) => [DIM[s][0] * (col + gap) - gap, DIM[s][1] * (row + gap) - gap]
    const [minW, minH] = px('S')
    const [maxW, maxH] = px('L')
    const rubber = (v: number, a: number, b: number) => (v < a ? a - Math.sqrt(a - v) * 2 : v > b ? b + Math.sqrt(v - b) * 2 : v)
    const start = box(cell)
    const sx = e.clientX
    const sy = e.clientY + scrollY
    let w = start.w
    let h = start.h
    let moved = false
    const shift = () => `translate(${start.x - cell.offsetLeft}px,${start.y - cell.offsetTop}px)`
    const follow = () => Object.assign(card.style, { width: `${w}px`, height: `${h}px`, transform: shift() })
    busy.current = true
    place.current = follow
    cell.classList.add('is-active', 'is-sizing')
    track(
      e,
      (ev) => {
        const dx = ev.clientX - sx
        const dy = ev.clientY + scrollY - sy
        if (Math.hypot(dx, dy) > 6) moved = true
        w = rubber(start.w + dx, minW, maxW)
        h = rubber(start.h + dy, minH, maxH)
        const dist = (s: WidgetSize) => Math.hypot(px(s)[0] - w, px(s)[1] - h)
        const best = SIZES.reduce((a, b) => (dist(b) < dist(a) ? b : a))
        card.style.width = card.style.height = ''
        setSize(id, best, cell)
        follow()
      },
      () => {
        const from = { transform: shift(), width: `${w}px`, height: `${h}px` }
        release(cell, from)
        // Короткое нажатие на уголок переключает размер по кругу.
        if (!moved) setSize(id, SIZES[(SIZES.indexOf(tilesRef.current.find((t) => t.id === id)!.size) + 1) % SIZES.length])
      },
    )
  }

  const drag = (id: WidgetId, cell: HTMLElement, e: ReactPointerEvent) => {
    e.preventDefault()
    const card = cardOf(cell)
    const start = box(cell)
    const sx = e.clientX
    const sy = e.clientY + scrollY
    let cx = e.clientX
    let cy = e.clientY
    let tx = 0
    let ty = 0
    let last: HTMLElement | null = null
    let raf = 0
    const follow = () => {
      tx = start.x + cx - sx - cell.offsetLeft
      ty = start.y + cy + scrollY - sy - cell.offsetTop
      card.style.transform = `translate(${tx}px,${ty}px) scale(1.03)`
    }
    const reorder = () => {
      const r = grid.current!.getBoundingClientRect()
      const x = cx - r.left
      const y = cy - r.top
      const over = cells().find((o) => o !== cell && x > o.offsetLeft && x < o.offsetLeft + o.offsetWidth && y > o.offsetTop && y < o.offsetTop + o.offsetHeight)
      if (!over || over === last) return void (last = over ?? null)
      last = over
      const target = over.dataset.widget as WidgetId
      change((all) => {
        const from = all.findIndex((t) => t.id === id)
        const to = all.findIndex((t) => t.id === target)
        const next = [...all]
        next.splice(to, 0, ...next.splice(from, 1))
        return next
      }, cell)
    }
    // У краёв экрана страница прокручивается сама: на телефоне палец занят блоком.
    const auto = () => {
      const d = cy < 80 ? -9 : cy > innerHeight - 80 ? 9 : 0
      if (d) {
        scrollBy(0, d)
        reorder()
        follow()
      }
      raf = requestAnimationFrame(auto)
    }
    busy.current = true
    place.current = follow
    cell.classList.add('is-active')
    auto()
    track(
      e,
      (ev) => {
        cx = ev.clientX
        cy = ev.clientY
        follow()
        reorder()
      },
      () => {
        cancelAnimationFrame(raf)
        release(cell, { transform: `translate(${tx}px,${ty}px) scale(1.03)`, width: `${cell.offsetWidth}px`, height: `${cell.offsetHeight}px` })
      },
    )
  }

  // Нажатие на сам блок: в правке тащим, вне правки долгое нажатие включает правку.
  const press = (id: WidgetId, editing: boolean, e: ReactPointerEvent<HTMLElement>) => {
    if (busy.current || e.button) return
    if ((e.target as HTMLElement).closest('.tile-del, .tile-grip')) return
    if (editing) return drag(id, e.currentTarget, e)
    if (e.pointerType === 'mouse' && (e.target as HTMLElement).closest('a, button, input, label')) return
    const { clientX, clientY } = e
    const stop = () => {
      clearTimeout(timer)
      removeEventListener('pointerup', stop)
      removeEventListener('pointercancel', stop)
      removeEventListener('pointermove', far)
    }
    const far = (ev: PointerEvent) => Math.hypot(ev.clientX - clientX, ev.clientY - clientY) > 8 && stop()
    const timer = setTimeout(() => {
      stop()
      startEditing()
      navigator.vibrate?.(12)
    }, 450)
    addEventListener('pointerup', stop)
    addEventListener('pointercancel', stop)
    addEventListener('pointermove', far)
  }

  const gripKey = (id: WidgetId, e: KeyboardEvent) => {
    const d = /Right|Down/.test(e.key) ? 1 : /Left|Up/.test(e.key) ? -1 : e.key === 'Enter' || e.key === ' ' ? 0 : null
    if (d === null || e.altKey) return
    e.preventDefault()
    const i = SIZES.indexOf(tilesRef.current.find((t) => t.id === id)!.size)
    setSize(id, SIZES[d === 0 ? (i + 1) % SIZES.length : Math.max(0, Math.min(SIZES.length - 1, i + d))])
  }

  const moveKey = (id: WidgetId, e: KeyboardEvent<HTMLElement>) => {
    const d = /Right|Down/.test(e.key) ? 1 : /Left|Up/.test(e.key) ? -1 : 0
    if (!e.altKey || !d) return
    e.preventDefault()
    change((all) => {
      const i = all.findIndex((t) => t.id === id)
      const j = i + d
      if (j < 0 || j >= all.length) return all
      const next = [...all]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  // Ответ сервера после сохранения: без анимации, он совпадает с тем, что на экране.
  const reset = (next: Tile[]) => {
    tilesRef.current = next
    setTiles(next)
  }

  useEffect(() => () => void (place.current = null), [])

  return { grid, tiles, change, reset, resize, press, gripKey, moveKey }
}
