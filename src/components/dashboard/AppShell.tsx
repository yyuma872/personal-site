'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MONOGRAM } from '@/config/site'

// Оболочка кабинета в стиле macOS (design/mockups/11-dashboard.html › AppShell): боковая панель, до 760px нижняя строка вкладок.
export const SHELL_NAV = [
  { href: '/dashboard', label: 'Главная', short: 'Главная', icon: 'home' },
  { href: '/dashboard/documents', label: 'Документы', short: 'Документы', icon: 'docs' },
  { href: '/dashboard/knowledge', label: 'База знаний', short: 'Знания', icon: 'notes' },
  { href: '/dashboard/portfolio', label: 'Портфолио', short: 'Портфолио', icon: 'work' },
  { href: '/dashboard/projects', label: 'Проекты', short: 'Проекты', icon: 'projects' },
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

export function AppShell({ email, children }: { email: string; children: ReactNode }) {
  const path = usePathname()
  const item = (i: { href: string; label: string; short: string; icon: string }, cls: string) => (
    <Link key={i.href} className={cls} href={i.href} aria-label={i.label} aria-current={isCurrent(path, i.href) ? 'page' : undefined}>
      <ShellIcon name={i.icon} />
      <span className="l-full">{i.label}</span>
      <span className="l-short">{i.short}</span>
    </Link>
  )
  return (
    <div className="app" data-dashboard="">
      <aside className="shell-sidebar glass" data-shell-sidebar="" aria-label="Кабинет">
        <Link className="shell-brand" href="/dashboard" aria-label="Кабинет, главная">
          <span className="mark" aria-hidden="true">{MONOGRAM}</span>
          <span>
            <b>Кабинет</b>
            <small>{email}</small>
          </span>
        </Link>
        <nav className="shell-nav" aria-label="Разделы">
          {SHELL_NAV.map((i) => item(i, 'shell-link'))}
        </nav>
        <div className="shell-foot">{item(SETTINGS, 'shell-settings')}</div>
      </aside>
      <main className="shell-main" id="main">
        {children}
      </main>
    </div>
  )
}
