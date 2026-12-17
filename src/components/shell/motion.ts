// Движение меню (DESIGN.md › Движение, › Капсула меню).
export const EASE_OUT = [0.23, 1, 0.32, 1] as const
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const
// Морфинг капсулы в лист: общий layoutId и пружина.
export const SPRING = { type: 'spring', duration: 0.5, bounce: 0.15 } as const
export const MENU_ID = 'site-menu'
export const SHELL_RADIUS = 28
// Под reduced motion форма не перетекает, только прозрачность 200ms.
export const FADE = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.2, ease: EASE_OUT } }
