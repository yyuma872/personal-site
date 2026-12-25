import { box, erase, fill } from '@/components/landing/engine/shapes'

// Пиксельные рисунки 72×48 из макета: обложки работ, опыт в резюме, замок и лист документов.
type G = CanvasRenderingContext2D

const dots = (g: G, x: number, y: number, r: number, paint: typeof fill) => {
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + r * 0.6) paint(g, x + i, y + j, 1, 1)
}
const disc = (g: G, x: number, y: number, r: number) => dots(g, x, y, r, fill)
const cut = (g: G, x: number, y: number, r: number) => dots(g, x, y, r, erase)
const checker = (g: G, x: number, y: number, w: number, h: number) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((i + j) % 2 === 0) fill(g, x + i, y + j, 1, 1)
}
const bubble = (g: G, x: number, y: number, w: number, h: number, right = false, outline = false) => {
  if (outline) box(g, x, y, w, h)
  else fill(g, x, y, w, h)
  if (right) fill(g, x + w - 3, y + h, 3, 2)
  else fill(g, x, y + h, 3, 2)
}

export const ART: Record<string, (g: G) => void> = {
  landing(g) {
    box(g, 3, 2, 66, 44)
    fill(g, 3, 8, 66, 1)
    fill(g, 6, 4, 14, 2)
    fill(g, 8, 13, 24, 4)
    fill(g, 8, 19, 18, 4)
    fill(g, 8, 27, 22, 1)
    fill(g, 8, 30, 19, 1)
    fill(g, 8, 35, 14, 6)
    for (let x = 0; x < 29; x++) {
      const h = Math.round(10 + 7 * Math.sin(x * 0.24) + 3 * Math.sin(x * 0.7 + 2))
      for (let y = 0; y < h; y++) if (y < h - 5 || (x + y) % 2) fill(g, 38 + x, 42 - y, 1, 1)
    }
    disc(g, 58, 16, 3)
  },
  bot(g) {
    bubble(g, 4, 3, 38, 12)
    erase(g, 8, 7, 28, 1)
    erase(g, 8, 10, 20, 1)
    bubble(g, 32, 19, 36, 11, true, true)
    fill(g, 36, 23, 26, 1)
    fill(g, 36, 26, 18, 1)
    box(g, 4, 37, 20, 8)
    fill(g, 26, 37, 20, 8)
    box(g, 48, 37, 20, 8)
    fill(g, 9, 41, 10, 1)
    erase(g, 31, 41, 10, 1)
    fill(g, 53, 41, 10, 1)
  },
  booking(g) {
    box(g, 10, 3, 52, 42)
    fill(g, 10, 3, 52, 8)
    erase(g, 15, 6, 16, 2)
    erase(g, 52, 6, 2, 2)
    erase(g, 56, 6, 2, 2)
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 6; x++) {
        const X = 15 + x * 7
        const Y = 15 + y * 7
        if (y === 2 && x === 3) {
          fill(g, X - 1, Y - 1, 7, 6)
          erase(g, X + 1, Y + 2, 1, 1)
          erase(g, X + 2, Y + 3, 1, 1)
          erase(g, X + 3, Y + 1, 1, 2)
          erase(g, X + 4, Y, 1, 1)
        } else if ((x + y * 2) % 5) box(g, X, Y, 5, 4)
        else fill(g, X + 2, Y + 1, 1, 2)
      }
    }
  },
  card(g) {
    box(g, 14, 2, 44, 44)
    disc(g, 36, 14, 6)
    for (let j = 0; j < 7; j++) fill(g, (27 - j * 0.3) | 0, 29 - j, (18 + j * 0.6) | 0, 1)
    erase(g, 33, 21, 6, 1)
    fill(g, 24, 33, 24, 2)
    fill(g, 28, 37, 16, 1)
    fill(g, 27, 41, 4, 3)
    fill(g, 34, 41, 4, 3)
    fill(g, 41, 41, 4, 3)
  },
  bell(g) {
    for (let y = 0; y < 24; y++) {
      const w = y < 5 ? 5 + y * 1.6 : y < 18 ? 13 : 13 + (y - 17) * 1.3
      fill(g, Math.round(24 - w), 8 + y, Math.round(w * 2), 1)
    }
    fill(g, 22, 4, 4, 4)
    fill(g, 20, 34, 8, 3)
    fill(g, 22, 37, 4, 2)
    erase(g, 17, 14, 2, 12)
    bubble(g, 44, 8, 24, 12, false, true)
    fill(g, 48, 12, 16, 1)
    fill(g, 48, 15, 10, 1)
    bubble(g, 48, 27, 20, 11)
    erase(g, 52, 31, 12, 1)
    erase(g, 52, 34, 7, 1)
    for (const [x, y] of [[4, 14], [3, 20], [4, 26]]) fill(g, x, y, 3, 2)
  },
  cart(g) {
    fill(g, 8, 8, 9, 3)
    for (let i = 0; i < 20; i++) fill(g, 16 + Math.round(i * 0.35), 8 + i, 3, 1)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 42 - y * 0.7; x++) if (y % 4 === 0 || x % 5 === 0 || y === 15) fill(g, 20 + Math.round(y * 0.35) + x, 12 + y, 1, 1)
    fill(g, 24, 31, 34, 3)
    disc(g, 30, 40, 4)
    disc(g, 52, 40, 4)
    cut(g, 30, 40, 1)
    cut(g, 52, 40, 1)
    fill(g, 28, 3, 10, 9)
    fill(g, 41, 6, 8, 6)
  },
  shop(g) {
    box(g, 3, 2, 66, 44)
    fill(g, 3, 8, 66, 1)
    fill(g, 6, 4, 14, 2)
    for (let i = 0; i < 6; i++) {
      const x = 8 + (i % 3) * 20
      const y = 12 + ((i / 3) | 0) * 17
      box(g, x, y, 16, 14)
      if (i === 1) fill(g, x + 4, y + 3, 8, 5)
      else if (i === 3) disc(g, x + 8, y + 5, 2)
      else if (i === 4) for (let k = 0; k < 5; k++) fill(g, x + 8 - k, y + 2 + k, k * 2 + 1, 1)
      else checker(g, x + 4, y + 3, 8, 5)
      fill(g, x + 3, y + 11, 7, 1)
    }
  },
  faq(g) {
    bubble(g, 6, 3, 42, 32)
    for (const [x, y, w, h] of [[21, 9, 10, 3], [18, 11, 4, 4], [30, 11, 4, 6], [26, 16, 6, 3], [24, 18, 4, 5], [24, 26, 4, 3]]) erase(g, x, y, w, h)
    bubble(g, 40, 31, 28, 13, true)
    erase(g, 40, 31, 28, 1)
    erase(g, 40, 31, 1, 13)
    erase(g, 45, 36, 18, 1)
    erase(g, 45, 39, 11, 1)
  },
  cabinet(g) {
    box(g, 8, 3, 56, 42)
    disc(g, 18, 12, 4)
    fill(g, 26, 9, 22, 2)
    fill(g, 26, 13, 14, 1)
    fill(g, 8, 20, 56, 1)
    fill(g, 17, 31, 38, 1)
    disc(g, 17, 31, 3)
    disc(g, 36, 31, 3)
    disc(g, 55, 31, 3)
    cut(g, 55, 31, 1)
    fill(g, 12, 38, 10, 1)
    fill(g, 31, 38, 10, 1)
    fill(g, 50, 38, 10, 1)
  },
  panel(g) {
    box(g, 2, 2, 68, 44)
    fill(g, 2, 2, 13, 44)
    for (let i = 0; i < 5; i++) erase(g, 5, 7 + i * 7, 7, i === 1 ? 4 : 1)
    ;[9, 16, 12, 22, 18, 27, 20, 31].forEach((h, i) => fill(g, 20 + i * 6, 42 - h, 4, h))
    fill(g, 19, 43, 48, 1)
    fill(g, 19, 6, 18, 2)
  },
  server(g) {
    for (let i = 0; i < 3; i++) {
      const y = 3 + i * 15
      box(g, 8, y, 56, 12)
      fill(g, 13, y + 4, 4, 4)
      fill(g, 20, y + 4, 4, 4)
      for (let x = 0; x < 10; x++) fill(g, (34 + x * 2.6) | 0, y + 4, 1, 4)
    }
    fill(g, 35, 15, 2, 3)
    fill(g, 35, 30, 2, 3)
  },
  lock(g) {
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 30; x++) {
        const d = Math.hypot(x - 14.5, y - 15)
        if ((d < 14.5 && d > 9.5 && y < 15) || (y >= 15 && ((x < 5 && x >= 0) || x >= 25))) fill(g, 21 + x, 1 + y, 1, 1)
      }
    }
    fill(g, 15, 20, 42, 27)
    cut(g, 36, 31, 4)
    erase(g, 34, 34, 5, 7)
  },
  paper(g) {
    box(g, 17, 1, 38, 46)
    fill(g, 23, 8, 18, 3)
    for (let i = 0; i < 6; i++) fill(g, 23, 15 + i * 4, i % 3 === 2 ? 17 : 26, 1)
    fill(g, 23, 41, 8, 1)
    disc(g, 46, 40, 4)
    cut(g, 46, 40, 1)
  },
}
