'use client'

import { ThemeSwitchView } from '@/components/theme/ThemeSwitch'
import { SignOutButton } from './SignOutButton'

const LABELS = { theme: 'Оформление', themeSystem: 'Системная', themeDark: 'Тёмная', themeLight: 'Светлая' }

export function SettingsPanel({ email }: { email: string }) {
  return (
    <div className="set-card">
      <div className="set-row">
        <span className="f-label">Оформление</span>
        <ThemeSwitchView labels={LABELS} />
      </div>
      <div className="set-row">
        <span className="f-label">Аккаунт</span>
        <p className="small">{email}</p>
        <SignOutButton />
      </div>
    </div>
  )
}
