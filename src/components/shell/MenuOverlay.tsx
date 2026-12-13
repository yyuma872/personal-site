'use client'

import { useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { MONOGRAM } from '@/config/site'
import { ThemeSwitch } from '@/components/theme/ThemeSwitch'
import { LangSwitch } from './LangSwitch'
import { OrderButton } from './OrderButton'
import { EASE_DRAWER, EASE_OUT, FADE, MENU_ID, SHELL_RADIUS, SPRING } from './motion'

export type MenuItem = 'home' | 'portfolio' | 'resume'
const LINKS: [MenuItem, string][] = [
  ['home', '/'],
  ['portfolio', '/portfolio'],
  ['resume', '/resume'],
]
const FOCUSABLE = 'a[href], button:not([disabled])'

type Props = { current: MenuItem | null; reduce: boolean; onClose: () => void }

// Раскрытое меню: стеклянный лист на весь экран. Escape закрывает, Tab не выходит за пределы листа.
export function MenuOverlay({ current, reduce, onClose }: Props) {
  const t = useTranslations('common')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const sheet = ref.current
    sheet?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key !== 'Tab' || !sheet) return
      const items = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const first = items[0]
      const last = items[items.length - 1]
      const inside = sheet.contains(document.activeElement)
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    const root = document.documentElement
    root.style.overflow = 'hidden'
    document.body.dataset.menuOpen = ''
    return () => {
      document.removeEventListener('keydown', onKey)
      root.style.overflow = ''
      delete document.body.dataset.menuOpen
    }
  }, [onClose])

  // Пункты появляются по очереди через 40ms, y 16 → 0; под reduced motion только прозрачность.
  const item = (i: number) =>
    reduce
      ? FADE
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0, transition: { duration: 0.42, ease: EASE_DRAWER, delay: 0.12 + i * 0.04 } },
          exit: { opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } },
        }
  const shell = reduce ? FADE : { layoutId: 'menu-shell', transition: SPRING }

  return (
    <motion.div
      id={MENU_ID}
      ref={ref}
      className="sheet glass"
      role="dialog"
      aria-modal="true"
      aria-label={t('menu')}
      style={{ borderRadius: SHELL_RADIUS }}
      {...shell}
    >
      <motion.div className="sheet-top" {...item(0)}>
        <Link className="mark" href="/" aria-label={t('home')} onClick={onClose}>
          {MONOGRAM}
        </Link>
        <button className="icon-btn" type="button" aria-label={t('close')} aria-expanded="true" aria-controls={MENU_ID} onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M3 3l12 12M15 3L3 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </motion.div>
      <nav className="sheet-nav" aria-label={t('menu')}>
        {LINKS.map(([id, href], i) => (
          <motion.div key={id} {...item(i + 1)}>
            <Link href={href} aria-current={current === id ? 'page' : undefined} onClick={onClose}>
              <span className="n">0{i + 1}</span>
              <span className="t">
                <span className="br" aria-hidden="true">[</span>
                {t(id)}
                <span className="br" aria-hidden="true">]</span>
              </span>
            </Link>
          </motion.div>
        ))}
      </nav>
      <motion.div className="sheet-bottom" {...item(4)}>
        <div className="sheet-prefs">
          <LangSwitch />
          <ThemeSwitch />
        </div>
        <OrderButton label={t('orderTg')} />
      </motion.div>
    </motion.div>
  )
}
