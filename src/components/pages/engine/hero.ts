import { fitFigure, type Rect } from './fit'

// Место фигуры (или картинки работы) в шапке. Доли — из макета; заголовок и подпись берутся из разметки,
// чтобы фигура не легла на название любой длины.
export function heroRect(hero: HTMLElement): Rect | null {
  const width = hero.clientWidth
  const height = hero.clientHeight
  const phone = innerWidth <= 820
  const low = innerHeight < 700
  const work = hero.classList.contains('wk1')
  const at = work
    ? { w: phone ? (low ? 0.6 : 0.86) : 0.42, h: phone ? 0.4 : 0.44, y: phone ? (low ? 0.475 : 0.52) : 0.31, x: phone ? 0.5 : 0.64 }
    : { w: phone ? (low ? 0.72 : 0.86) : 0.44, h: phone ? 0.4 : 0.5, y: phone ? (low ? 0.38 : 0.43) : 0.35, x: phone ? 0.5 : 0.58 }
  const cell = Math.min((width * at.w) / 72, (height * at.h) / 48)
  // В макете класс big (крупный заголовок «Опыт») достаётся и холсту шапки: его отступ сверху опускает фигуру.
  // Так макет и утверждён, поэтому отступ остаётся, а расчёт свободного места учитывает его.
  const shift = parseFloat(getComputedStyle(hero.querySelector('.big')!).marginTop) || 0
  const box = { x: width * at.x - 36 * cell, y: height * at.y - 24 * cell + shift, width: 72 * cell, height: 48 * cell }
  // Сверху и снизу у рисунка по два-три пустых ряда из 48: они могут заходить на текст. У картинки полей нет.
  const pad = hero.querySelector('.shot') ? 0 : cell * 2
  const ink = { ...box, y: box.y + pad, height: box.height - pad * 2 }
  const fit = fitFigure(ink, freeSpace(hero, ink))
  if (!fit) return null
  const k = fit.height / ink.height
  // координаты холста (и картинки): они уже сдвинуты отступом
  return { x: fit.x, width: fit.width, y: fit.y - pad * k - shift, height: box.height * k }
}

// Свободная полоса: на телефоне между заголовком и подписью, на компьютере над тем из них, что под фигурой.
function freeSpace(hero: HTMLElement, box: Rect) {
  const title = hero.querySelector<HTMLElement>('h1')!
  const lead = hero.querySelector<HTMLElement>(':scope > p')
  if (innerWidth <= 820) return { top: title.offsetTop + title.offsetHeight + 4, bottom: lead ? lead.offsetTop - 4 : hero.clientHeight }
  const under = [title, lead].filter((el): el is HTMLElement => !!el && el.offsetLeft < box.x + box.width && el.offsetLeft + el.offsetWidth > box.x)
  return { top: 16, bottom: Math.min(hero.clientHeight, ...under.map((el) => el.offsetTop - 4)) }
}

// Длинным названию и описанию мало одного экрана: шапка растёт, чтобы фигуре осталось место.
export function growHero(hero: HTMLElement) {
  hero.style.minHeight = ''
  const { top, bottom } = freeSpace(hero, { x: hero.clientWidth / 2, y: 0, width: hero.clientWidth / 4, height: 1 })
  const need = 200 - (bottom - top)
  if (need > 40) hero.style.minHeight = `${Math.ceil(hero.offsetHeight + need)}px`
}

export const heroBox = (canvas: HTMLElement) => () => heroRect(canvas.closest<HTMLElement>('.ph')!)

export function placeHero(hero: HTMLElement) {
  growHero(hero)
  const shot = hero.querySelector<HTMLElement>('.shot')
  if (!shot) return
  const rect = heroRect(hero)
  shot.style.cssText = rect ? `left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px` : 'display:none'
}
