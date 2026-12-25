import { memory } from './memory'
import type { Init } from './stage'

// Портфолио: фильтр с ездящей капсулой, перестановка карточек, смена фигуры в шапке и подъём карточек из глубины.
const CYCLE = ['landing', 'bot', 'booking', 'panel']
const BY_TYPE: Record<string, string> = { web: 'landing', bot: 'bot', app: 'booking', panel: 'panel' }
const HASH: Record<string, string> = { web: 'web', site: 'web', bot: 'bot', app: 'app', miniapp: 'app', panel: 'panel' }

export const initPortfolio: Init = ({ world, signal, find, all, figure }) => {
  const hero = figure(find<HTMLCanvasElement>('canvas[data-hero]')!)!
  const bar = find('.flt')
  const pill = find('.flt i')
  const buttons = all<HTMLButtonElement>('.flt button')
  const cards = all<HTMLAnchorElement>('.wc')
  const inner = all('.wi')
  let filter = ''
  let next = performance.now() + 4200
  let index = 0

  const move = () => {
    const button = buttons.find((b) => b.getAttribute('aria-pressed') === 'true')
    if (!button || !bar || !pill) return
    pill.style.width = `${button.offsetWidth}px`
    pill.style.translate = `${button.offsetLeft}px 0`
    if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: button.offsetLeft - bar.clientWidth / 2 + button.offsetWidth / 2, behavior: world.calm ? 'instant' : 'smooth' })
  }
  // В две колонки правая карточка стоит ниже левой.
  const stagger = () => cards.filter((c) => !c.hidden).forEach((c, i) => c.classList.toggle('low', i % 2 === 1))

  function select(value: string, animate: boolean) {
    if (filter === value) return
    filter = memory.filter = value
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === value)))
    move()
    if (value) {
      hero.set(BY_TYPE[value])
      next = 1e12
    } else next = performance.now() + 2500
    const was = new Map(cards.filter((c) => !c.hidden).map((c) => [c, c.getBoundingClientRect()]))
    cards.forEach((c) => (c.hidden = !!value && c.dataset.type !== value))
    stagger()
    const top = find('.works')!.getBoundingClientRect().top + scrollY
    if (scrollY > top) scrollTo({ top: top + 2, behavior: 'instant' })
    if (!animate || world.calm) return
    cards
      .filter((c) => !c.hidden)
      .forEach((c, i) => {
        const now = c.getBoundingClientRect()
        const old = was.get(c)
        c.animate(
          old && Math.abs(old.top - now.top) < innerHeight * 1.5
            ? [{ transform: `translate(${old.left - now.left}px,${old.top - now.top}px)` }, { transform: 'none' }]
            : [{ opacity: 0, transform: 'translateY(60px) scale(.94)' }, { opacity: 1, transform: 'none' }],
          { duration: 520, delay: Math.min(i, 4) * 35, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' },
        )
      })
  }

  buttons.forEach((b) => b.addEventListener('click', () => select(b.dataset.f!, true), { signal }))
  cards.forEach((c) => c.addEventListener('click', () => (memory.scroll = scrollY), { signal }))
  stagger()
  move()
  document.fonts.ready.then(() => !signal.aborted && move())
  addEventListener('resize', move, { signal })

  const has = (value: string) => buttons.some((b) => b.dataset.f === value)
  // Хэш из старых ссылок (#bot) выбирает тип; возврат со страницы работы — прежний фильтр и место.
  const fromHash = () => {
    const value = HASH[location.hash.slice(1)]
    if (value && has(value)) select(value, false)
  }
  addEventListener('hashchange', fromHash, { signal })
  if (/^\/(ru|en)\/portfolio\/./.test(memory.from)) {
    const y = memory.scroll
    if (memory.filter && has(memory.filter)) select(memory.filter, false)
    requestAnimationFrame(() => !signal.aborted && scrollTo({ top: y, behavior: 'instant' }))
    memory.from = ''
  } else {
    memory.filter = ''
    fromHash()
  }

  return (t) => {
    if (!world.calm && t > next) {
      next = t + 4200
      index = (index + 1) % CYCLE.length
      if (hero.canvas.getBoundingClientRect().bottom > 0) hero.set(CYCLE[index], t)
    }
    if (world.calm) return
    // карточки поднимаются из глубины и выпрямляются к центру экрана
    for (const card of inner) {
      const rect = card.parentElement!.getBoundingClientRect()
      if (rect.bottom < -80 || rect.top > innerHeight + 80) continue
      const u = (rect.top + rect.height / 2 - innerHeight / 2) / (innerHeight * 0.5 + rect.height * 0.5)
      const k = Math.sign(u) * Math.max(0, Math.abs(u) - 0.3)
      card.style.transform = k > 0 ? `perspective(1500px) translate3d(0,${(k * k * 70).toFixed(1)}px,0) rotateX(${(-k * 16).toFixed(2)}deg) scale(${(1 - k * 0.07).toFixed(3)})` : 'none'
    }
  }
}
