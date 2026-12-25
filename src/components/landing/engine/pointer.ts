import type { World } from './world'

export function trackPointer(pointer: World['pointer'], signal: AbortSignal) {
  const off = () => {
    pointer.on = 0
  }
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return
      pointer.x = e.clientX
      pointer.y = e.clientY
      pointer.on = 1
    },
    { signal },
  )
  document.documentElement.addEventListener('pointerleave', off, { signal })
  addEventListener('blur', off, { signal })
}

// Отталкивание точки от курсора: сдвиг [dx, dy] в радиусе sqrt(radius2).
export function repel(pointer: World['pointer'], x: number, y: number, px: number, py: number, radius2: number, power: number): [number, number] {
  const dx = x - px
  const dy = y - py
  const dd = dx * dx + dy * dy
  if (pointer.force <= 0.01 || dd >= radius2) return [0, 0]
  const z = (1 - dd / radius2) ** 2 * power * pointer.force
  const l = Math.sqrt(dd) || 1
  return [(dx / l) * z, (dy / l) * z]
}
