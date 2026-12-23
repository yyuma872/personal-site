'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import NextLink from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { routing } from '@/i18n/routing'
import { Link, usePathname, useRouter } from '@/i18n/navigation'
import { BRAND } from '@/config/site'

const PHONE = '(max-width: 820px)'

type Key = 'home' | 'portfolio' | 'resume' | 'ask'
type Section = 'top' | 'works' | 'me' | 'ask'
const SECTIONS: Section[] = ['top', 'works', 'me', 'ask']
// Портфолио и резюме отдельные страницы, поэтому на главной подсвечены только «Главная» и «Заявка». Капсула на телефоне называет сам раздел.
const SECTION_KEY: Record<Section, Key> = { top: 'home', works: 'home', me: 'home', ask: 'ask' }
const SECTION_NAME = { top: 'home', works: 'works', me: 'me', ask: 'ask' } as const

const ICONS: Record<Key, ReactNode> = {
  home: <path d="M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5H9v5.5H5.5A1.5 1.5 0 0 1 4 19z" />,
  portfolio: (
    <>
      <rect x="3.8" y="4" width="9.5" height="9" rx="2" />
      <rect x="16.3" y="4" width="4" height="9" rx="1.6" />
      <rect x="3.8" y="16" width="16.5" height="4.2" rx="1.7" />
    </>
  ),
  resume: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.3c.7-4 3.6-6 7.5-6s6.8 2 7.5 6" />
    </>
  ),
  ask: (
    <>
      <path d="M20.8 3.5 3.2 10.3l6.6 3.3 3.4 6.9z" />
      <path d="m9.8 13.6 4.4-4.4" />
    </>
  ),
}
const ITEMS: [Key, string][] = [
  ['home', '/'],
  ['portfolio', '/portfolio'],
  ['resume', '/resume'],
  ['ask', '/#ask'],
]

// Вход в кабинет: он вне локалей, поэтому ссылка не из i18n.
function Cabinet({ inSheet = false }: { inSheet?: boolean }) {
  const t = useTranslations('common')
  const lock = (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </svg>
  )
  return (
    <NextLink className="cab" href="/dashboard" prefetch={false} rel="nofollow" style={{ '--i': ITEMS.length } as React.CSSProperties}>
      {!inSheet && lock}
      {t('cabinet')}
      {inSheet && lock}
    </NextLink>
  )
}

// Где мы: на главной — раздел, перешедший середину экрана; везде — нужна ли своя кнопка заявки в капсуле.
function usePlace(pathname: string) {
  const home = pathname === '/'
  const [state, setState] = useState<{ section: Section; calm: boolean }>({ section: 'top', calm: home })
  useEffect(() => {
    let raf = 0
    const check = () => {
      raf = 0
      let section: Section = 'top'
      let calm: boolean
      if (home) {
        for (const id of SECTIONS.slice(1)) {
          const el = document.getElementById(id === 'works' ? 'wk' : id)
          if (el && el.getBoundingClientRect().top < innerHeight * 0.5) section = id
        }
        calm = section === 'ask' || scrollY < innerHeight * 0.35
      } else {
        const dome = document.querySelector('.pub .dome')
        calm = !!dome && dome.getBoundingClientRect().top < innerHeight * 0.75
      }
      // кнопка уступает место названию, когда на экране уже есть своя кнопка заявки
      setState((s) => (s.section === section && s.calm === calm ? s : { section, calm }))
    }
    const request = () => {
      raf ||= requestAnimationFrame(check)
    }
    request()
    addEventListener('scroll', request, { passive: true })
    // высоту страницы меняет движок главной, уже без прокрутки
    const observer = new ResizeObserver(request)
    observer.observe(document.body)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('scroll', request)
      observer.disconnect()
    }
  }, [home, pathname])
  return { section: home ? state.section : null, calm: state.calm }
}

// Название страницы в капсуле на телефоне.
const nameOf = (pathname: string) => (pathname.startsWith('/privacy') || pathname.startsWith('/terms') ? ('documents' as const) : null)

function Lang() {
  const t = useTranslations('common')
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  return (
    <div className="lang" role="group" aria-label={t('lang')} data-lang-switch="" style={{ '--i': ITEMS.length + 1 } as React.CSSProperties}>
      {routing.locales.map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={locale === l} onClick={() => l !== locale && router.replace(pathname, { locale: l, scroll: false })}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

// Меню публичных страниц: вертикальная капсула слева, на телефоне капсула снизу, которая подрастает вверх.
export function SiteMenu() {
  const t = useTranslations('common')
  const locale = useLocale()
  const pathname = usePathname()
  const home = pathname === '/'
  const { section, calm } = usePlace(pathname)
  const current: Key | null = section ? SECTION_KEY[section] : pathname.startsWith('/portfolio') ? 'portfolio' : pathname.startsWith('/resume') ? 'resume' : null
  const [open, setOpen] = useState(false)
  const dock = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLElement>(null)
  const pill = useRef<HTMLElement>(null)
  const burger = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])

  useLayoutEffect(() => {
    const place = () => {
      const link = rail.current?.querySelector<HTMLElement>('a[aria-current]')
      const el = pill.current!
      el.style.visibility = link ? 'visible' : 'hidden'
      if (!link) return
      el.style.height = `${link.offsetHeight}px`
      el.style.translate = `0 ${link.offsetTop}px`
    }
    place()
    // на телефоне капсула скрыта и размеров не имеет: пересчитать при смене ширины
    addEventListener('resize', place)
    return () => removeEventListener('resize', place)
  }, [current, locale])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const { signal } = controller
    const startY = scrollY
    document.addEventListener('pointerdown', (e) => !dock.current?.contains(e.target as Node) && close(), { signal })
    addEventListener('scroll', () => Math.abs(scrollY - startY) > 40 && close(), { passive: true, signal })
    addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return
        close()
        burger.current?.focus()
      },
      { signal },
    )
    matchMedia(PHONE).addEventListener('change', close, { signal })
    return () => controller.abort()
  }, [open, close])

  // На самой главной пункты ведут по разделам плавной прокруткой (как в макете), а не новой навигацией.
  const go = (href: string) => (e: MouseEvent) => {
    close()
    if (!home || (href !== '/' && href !== '/#ask') || e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (href === '/') scrollTo({ top: 0 })
    else document.getElementById('ask')?.scrollIntoView()
  }

  const aria = (key: Key, href: string) => (current === key ? (pathname === href ? 'page' : 'true') : undefined)

  return (
    <>
      <nav id="rail" ref={rail} aria-label={t('menuLabel')}>
        <i id="pill" ref={pill} aria-hidden="true" />
        <Link className="logo" href="/" prefetch={false} aria-label={t('brandHome')} onClick={go('/')}>
          {BRAND}
        </Link>
        {ITEMS.map(([key, href]) => (
          <Link key={key} href={href} prefetch={false} aria-current={aria(key, href)} onClick={go(href)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[key]}</svg>
            {t(key)}
          </Link>
        ))}
        <Cabinet />
        <Lang />
      </nav>
      <div id="dock" ref={dock} className={`${open ? 'open' : ''}${calm || open ? ' calm' : ''}`}>
        <div className="list" id="sheet" inert={!open}>
          <nav className="links" aria-label={t('menuLabel')}>
            {ITEMS.map(([key, href], i) => (
              <Link key={key} href={href} prefetch={false} aria-current={aria(key, href)} onClick={go(href)} style={{ '--i': i } as React.CSSProperties}>
                {t(key)}
              </Link>
            ))}
            <Cabinet inSheet />
          </nav>
          <Lang />
        </div>
        <div className="bar">
          <Link className="logo" href="/" prefetch={false} aria-label={t('brandHome')} onClick={go('/')}>
            {BRAND[0]}
          </Link>
          <div className="mid">
            <Link href="/#ask" prefetch={false} onClick={go('/#ask')}>
              {t('cta')}
            </Link>
            <span aria-hidden={!calm && !open}>{section ? t(SECTION_NAME[section]) : current ? t(current) : nameOf(pathname) ? t('documents') : BRAND}</span>
          </div>
          <button id="burger" ref={burger} type="button" aria-expanded={open} aria-controls="sheet" onClick={() => setOpen(!open)}>
            <i aria-hidden="true" />
            <b style={{ fontWeight: 600 }}>{open ? t('closeMenu') : t('menu')}</b>
          </button>
        </div>
      </div>
    </>
  )
}
