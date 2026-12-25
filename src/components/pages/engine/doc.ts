import type { Init } from './stage'

// Документы: оглавление прокручивает к разделу и подсвечивает тот, что читают. На телефоне оно свёрнуто.
export const initDoc: Init = ({ world, signal, find, all }) => {
  const sections = all('article section')
  const buttons = all<HTMLButtonElement>('[data-go]')
  const details = find<HTMLDetailsElement>('.toc details')!
  if (innerWidth <= 820) details.open = false
  buttons.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        if (innerWidth <= 820) details.open = false
        const y = sections[Number(b.dataset.go)].getBoundingClientRect().top + scrollY - 40
        scrollTo({ top: y, behavior: world.calm ? 'instant' : 'smooth' })
      },
      { signal },
    ),
  )
  let current = -1
  return () => {
    let k = 0
    sections.forEach((s, i) => {
      if (s.getBoundingClientRect().top < innerHeight * 0.4) k = i
    })
    if (scrollY + innerHeight > document.documentElement.scrollHeight - 60) k = sections.length - 1
    if (k === current) return
    current = k
    buttons.forEach((b, i) => (i === k ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')))
  }
}
