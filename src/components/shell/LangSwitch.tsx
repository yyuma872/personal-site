'use client'

import { useTransition } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { routing } from '@/i18n/routing'
import { usePathname, useRouter } from '@/i18n/navigation'

// Переключатель языка: текущий отмечен aria-pressed, смена сохраняет путь (/ru/resume → /en/resume).
export function LangSwitch() {
  const t = useTranslations('common')
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const [, startTransition] = useTransition()

  return (
    <div className="seg" role="group" aria-label={t('lang')} data-lang-switch="">
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={locale === l}
          onClick={() => l !== locale && startTransition(() => router.replace(pathname, { locale: l }))}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
