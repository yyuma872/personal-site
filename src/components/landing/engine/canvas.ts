// Холст под размер элемента с учётом плотности пикселей. Возвращает контекст и размеры в CSS-пикселях.
export function fitCanvas(canvas: HTMLCanvasElement, maxRatio = 2): [CanvasRenderingContext2D, number, number] {
  const k = Math.min(devicePixelRatio || 1, maxRatio)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) {
    canvas.width = Math.round(w * k)
    canvas.height = Math.round(h * k)
  }
  const g = canvas.getContext('2d')!
  g.setTransform(k, 0, 0, k, 0, 0)
  return [g, w, h]
}
