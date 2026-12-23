// Фигуры рисуются на крошечном холсте, один его пиксель = один квадрат сцены.
export type Cell = [x: number, y: number, alpha: number]
type Paint = (g: CanvasRenderingContext2D, cols: number, rows: number) => void

export function raster(cols: number, rows: number, paint: Paint): Cell[] {
  const canvas = document.createElement('canvas')
  canvas.width = cols
  canvas.height = rows
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.fillStyle = '#fff'
  paint(g, cols, rows)
  const data = g.getImageData(0, 0, cols, rows).data
  const cells: Cell[] = []
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = data[(y * cols + x) * 4 + 3] / 255
      if (a > 0.32) cells.push([x, y, a > 0.75 ? 1 : 0.62])
    }
  }
  return cells
}

type G = CanvasRenderingContext2D
export const fill = (g: G, x: number, y: number, w: number, h: number) => g.fillRect(x, y, w, h)
export const erase = (g: G, x: number, y: number, w: number, h: number) => g.clearRect(x, y, w, h)
export const box = (g: G, x: number, y: number, w: number, h: number) => {
  fill(g, x, y, w, h)
  erase(g, x + 1, y + 1, w - 2, h - 2)
}

// Окно сайта
function site(g: G) {
  box(g, 0, 0, 76, 48)
  fill(g, 0, 7, 76, 1)
  box(g, 4, 2, 68, 4)
  fill(g, 5, 13, 26, 4)
  fill(g, 5, 19, 20, 4)
  fill(g, 5, 27, 24, 1)
  fill(g, 5, 30, 21, 1)
  fill(g, 5, 33, 23, 1)
  fill(g, 5, 38, 15, 6)
  erase(g, 8, 40, 9, 2)
  box(g, 38, 12, 33, 31)
  for (let x = 0; x < 31; x++) {
    const h = Math.round(9 + 7 * Math.sin(x * 0.23) + 4 * Math.sin(x * 0.61 + 2))
    for (let y = 0; y < h; y++) if (y < h - 5 || (x + y) % 2) fill(g, 39 + x, 41 - y, 1, 1)
  }
  fill(g, 60, 16, 5, 5)
  fill(g, 59, 17, 7, 3)
  fill(g, 61, 15, 3, 7)
}

// Чат с ботом
function chat(g: G) {
  const bubble = (x: number, y: number, w: number, h: number, outgoing = false) => {
    if (outgoing) {
      box(g, x, y, w, h)
      fill(g, x + w - 3, y + h, 3, 2)
    } else {
      fill(g, x, y, w, h)
      fill(g, x, y + h, 3, 2)
    }
  }
  bubble(0, 0, 42, 13)
  erase(g, 4, 4, 32, 1)
  erase(g, 4, 7, 24, 1)
  bubble(28, 18, 36, 10, true)
  fill(g, 32, 22, 26, 1)
  fill(g, 32, 24, 18, 1)
  bubble(0, 33, 34, 9)
  erase(g, 4, 36, 24, 1)
  erase(g, 4, 38, 16, 1)
  box(g, 0, 46, 19, 6)
  box(g, 22, 46, 19, 6)
  fill(g, 44, 46, 20, 6)
  fill(g, 4, 48, 11, 1)
  fill(g, 26, 48, 11, 1)
  erase(g, 48, 48, 12, 1)
}

// Телефон с Mini App
function phone(g: G) {
  box(g, 0, 0, 36, 66)
  erase(g, 0, 0, 2, 1)
  erase(g, 34, 0, 2, 1)
  erase(g, 0, 65, 2, 1)
  erase(g, 34, 65, 2, 1)
  fill(g, 13, 2, 10, 2)
  fill(g, 4, 8, 17, 3)
  fill(g, 4, 13, 11, 1)
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 7; x++) {
      if (y === 0 && x < 2) continue
      if (x === 4 && y === 2) fill(g, 3 + x * 4, 17 + y * 5, 4, 4)
      else fill(g, 4 + x * 4, 18 + y * 5, 2, 2)
    }
  }
  for (let i = 0; i < 3; i++) {
    if (i === 1) fill(g, 4 + i * 10, 45, 8, 5)
    else box(g, 4 + i * 10, 45, 8, 5)
  }
  fill(g, 4, 54, 28, 7)
  erase(g, 11, 57, 14, 1)
}

export const SHAPES = [
  { cols: 76, rows: 48, paint: site },
  { cols: 64, rows: 52, paint: chat },
  { cols: 36, rows: 66, paint: phone },
]
