'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BRAND } from '@/config/site'
import { PlayerProvider, usePlayer } from '@/components/player/PlayerProvider'
import type { Track } from '@/lib/music/types'
import { MusicDialog } from './music/MusicDialog'
import { dashboardSource } from './music/source'
import { sendToChat } from '@/server/music'

// Оболочка кабинета в стиле macOS (design/mockups/11-dashboard.html › AppShell): боковая панель, до 760px нижняя строка вкладок.
// На телефоне восемь пунктов не помещаются: разделы с more уходят в шторку «Ещё».
export const SHELL_NAV = [
  { href: '/dashboard', label: 'Главная', short: 'Главная', icon: 'home' },
  { href: '/dashboard/leads', label: 'Заявки', short: 'Заявки', icon: 'leads' },
  { href: '/dashboard/documents', label: 'Документы', short: 'Документы', icon: 'docs', more: true },
  { href: '/dashboard/knowledge', label: 'База знаний', short: 'Знания', icon: 'notes' },
  { href: '/dashboard/portfolio', label: 'Портфолио', short: 'Портфолио', icon: 'work', more: true },
  { href: '/dashboard/projects', label: 'Проекты', short: 'Проекты', icon: 'projects' },
  { href: '/dashboard/music', label: 'Музыка', short: 'Музыка', icon: 'music' },
] as const
const SETTINGS = { href: '/dashboard/settings', label: 'Настройки', short: 'Настройки', icon: 'gear' } as const

const ICONS: Record<string, ReactNode> = {
  home: <path d="M3.5 9 10 3.5 16.5 9v7a1 1 0 0 1-1 1h-3.5v-4.5h-4V17H4.5a1 1 0 0 1-1-1z" />,
  docs: (
    <>
      <path d="M5 2.5h6.5L15.5 6.5V17a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5z" />
      <path d="M11.5 2.5v4h4M7.5 10.5h5M7.5 13.5h5" />
    </>
  ),
  notes: (
    <>
      <path d="M3.5 4.5c2.2-.9 4.4-.9 6.5.6 2.1-1.5 4.3-1.5 6.5-.6v11c-2.2-.9-4.4-.9-6.5.6-2.1-1.5-4.3-1.5-6.5-.6z" />
      <path d="M10 5.1v11" />
    </>
  ),
  work: (
    <>
      <rect x="2.5" y="3.5" width="15" height="11" rx="2" />
      <path d="M7 17.5h6M10 14.5v3" />
    </>
  ),
  projects: <path d="M4.5 17.5v-15M4.5 3.5h9l-2 3 2 3h-9" />,
  music: (
    <>
      <path d="M7.5 14.5v-10l8-1.7v10" />
      <circle cx="5.5" cy="14.5" r="2" />
      <circle cx="13.5" cy="12.8" r="2" />
    </>
  ),
  leads: (
    <>
      <path d="M3 11.5 5 4.5h10l2 7V16a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 3 16z" />
      <path d="M3 11.5h4l1 2h4l1-2h4" />
    </>
  ),
  more: <path d="M4.5 10h.01M10 10h.01M15.5 10h.01" strokeWidth="2.6" />,
  gear: (
    <>
      <circle cx="10" cy="10" r="2.6" />
      <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
    </>
  ),
}

function ShellIcon({ name }: { name: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  )
}

const isCurrent = (path: string, href: string) => (href === '/dashboard' ? path === href : path === href || path.startsWith(`${href}/`))

export function AppShell({ email, tracks, newLeads, children }: { email: string; tracks: Track[]; newLeads: number | null; children: ReactNode }) {
  return (
    <div className="app" data-dashboard="">
      {/* Плеер живёт в оболочке: переход между разделами музыку не прерывает. */}
      <PlayerProvider source={dashboardSource} tracks={tracks} onSend={sendToChat}>
        <Shell email={email} newLeads={newLeads}>{children}</Shell>
      </PlayerProvider>
    </div>
  )
}

function Shell({ email, newLeads, children }: { email: string; newLeads: number | null; children: ReactNode }) {
  const path = usePathname()
  const { open } = usePlayer()
  const [more, setMore] = useState(false)
  const item = (i: { href: string; label: string; short: string; icon: string; more?: boolean }, cls: string) => {
    const badge = i.icon === 'leads' ? (newLeads ?? 0) : 0
    return (
      <Link
        key={i.href}
        className={i.more ? `${cls} in-more` : cls}
        href={i.href}
        aria-label={badge ? `${i.label}, новых: ${badge}` : i.label}
        aria-current={isCurrent(path, i.href) ? 'page' : undefined}
        onClick={() => setMore(false)}
      >
        <ShellIcon name={i.icon} />
        <span className="l-full">{i.label}</span>
        <span className="l-short">{i.short}</span>
        {badge > 0 && <span className="shell-badge" data-new-leads="" aria-hidden="true">{badge > 99 ? '99+' : badge}</span>}
      </Link>
    )
  }
  // null: заявки на сайте не хранятся (LEADS_STORE=off), раздела нет в меню.
  const nav = SHELL_NAV.filter((i) => i.icon !== 'leads' || newLeads !== null)
  const hidden = [...nav.filter((i) => 'more' in i), SETTINGS]
  return (
    <>
      {/* Под открытым большим плеером меню и раздел не берут фокус. */}
      <aside className="shell-sidebar glass" data-shell-sidebar="" aria-label="Кабинет" inert={open}>
        <Link className="shell-brand" href="/dashboard" aria-label="Кабинет, главная">
          <span className="mark" aria-hidden="true">{BRAND[0]}</span>
          <span>
            <b className="wordmark">{BRAND}</b>
            <small>{email}</small>
          </span>
        </Link>
        <nav className="shell-nav" aria-label="Разделы">
          {nav.map((i) => item(i, 'shell-link'))}
          <button type="button" className="shell-link shell-more" aria-haspopup="dialog" aria-expanded={more} data-current={hidden.some((i) => isCurrent(path, i.href)) || undefined} onClick={() => setMore(true)}>
            <ShellIcon name="more" />
            <span className="l-short">Ещё</span>
          </button>
        </nav>
        <div className="shell-foot">{item(SETTINGS, 'shell-settings')}</div>
      </aside>
      {more && (
        <MusicDialog title="Ещё" className="more-sheet" onClose={() => setMore(false)}>
          <nav className="more-nav" aria-label="Другие разделы">
            {hidden.map((i) => item({ ...i, more: false }, 'more-link'))}
          </nav>
        </MusicDialog>
      )}
      <main className="shell-main" id="main" inert={open}>
        {children}
      </main>
    </>
  )
}
