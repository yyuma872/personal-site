'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion, preloadFeatures, useReducedMotion } from 'motion/react'
import { useTranslations } from 'next-intl'
import { Link, usePathname } from '@/i18n/navigation'
import { MONOGRAM } from '@/config/site'
import { useCapsuleTuck } from './capsule-tuck'
import { MenuOverlay, type MenuItem } from './MenuOverlay'
import { OrderButton } from './OrderButton'
import { FADE, MENU_ID, SHELL_RADIUS, SPRING } from './motion'

function currentItem(pathname: string): MenuItem | null {
  if (pathname === '/') return 'home'
  if (pathname.startsWith('/portfolio')) return 'portfolio'
  if (pathname.startsWith('/resume')) return 'resume'
  return null
}

// Капсула меню (DESIGN.md › Капсула меню): морфится в стеклянный лист на весь экран.
// На телефоне стоит внизу и уступает место кнопке заказа в контенте (useCapsuleTuck).
export function MenuCapsule() {
  const t = useTranslations('common')
  const current = currentItem(usePathname())
  const reduce = !!useReducedMotion()
  const [open, setOpen] = useState(false)
  const tucked = useCapsuleTuck() && !open
  const btnRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const close = useCallback(() => setOpen(false), [])

  // Код layout-анимаций в motion грузится лениво: подтягиваем заранее, чтобы первое открытие не потеряло морфинг.
  useEffect(() => {
    preloadFeatures().catch(() => {})
  }, [])

  // После закрытия фокус возвращается на кнопку «Меню».
  useEffect(() => {
    if (open) wasOpen.current = true
    else if (wasOpen.current) {
      wasOpen.current = false
      btnRef.current?.focus()
    }
  }, [open])

  const shell = reduce ? FADE : { layoutId: 'menu-shell', transition: SPRING }

  return (
    <MotionConfig reducedMotion="user">
      <motion.div className="menu-layer" layoutRoot data-tucked={tucked ? '' : undefined} inert={tucked}>
        <AnimatePresence initial={false}>
          {open ? (
            <MenuOverlay key="sheet" current={current} reduce={reduce} onClose={close} />
          ) : (
            <motion.nav key="capsule" className="capsule glass" aria-label={t('menu')} data-menu-capsule="" style={{ borderRadius: SHELL_RADIUS }} {...shell}>
              <Link className="mark" href="/" aria-label={t('home')}>
                {MONOGRAM}
              </Link>
              <Link className="cap-link cap-pf" href="/portfolio">
                [{t('portfolio')}]
              </Link>
              <OrderButton small className="grow" label={`[${t('order')}]`} />
              <button ref={btnRef} className="menu-btn" type="button" aria-expanded="false" aria-controls={MENU_ID} onClick={() => setOpen(true)}>
                <span className="burger" aria-hidden="true">
                  <i />
                  <i />
                </span>
                [{t('menu')}]
              </button>
            </motion.nav>
          )}
        </AnimatePresence>
      </motion.div>
    </MotionConfig>
  )
}
