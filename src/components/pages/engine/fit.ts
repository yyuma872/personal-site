export type Rect = { x: number; y: number; width: number; height: number }
export type Free = { top: number; bottom: number }

const MIN = 60

// Фигура шапки не ложится на заголовок и подпись: остаётся как в макете, а если не помещается —
// сдвигается в свободную полосу и сжимается без искажения. Нет места — нет фигуры.
export function fitFigure(box: Rect, free: Free): Rect | null {
  const space = free.bottom - free.top
  if (space < MIN) return null
  const k = Math.min(1, space / box.height)
  const width = box.width * k
  const height = box.height * k
  const y = Math.max(free.top, Math.min(box.y + (box.height - height) / 2, free.bottom - height))
  return { x: box.x + (box.width - width) / 2, y, width, height }
}
