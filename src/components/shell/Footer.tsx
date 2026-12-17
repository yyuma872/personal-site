import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { LangSwitch } from './LangSwitch'

export async function Footer() {
  const t = await getTranslations('common')
  return (
    <footer className="site-footer">
      <div className="wrap">
        <span>{t('footer')}</span>
        <div className="links">
          <Link className="link" href="/privacy" prefetch={false}>
            {t('privacy')}
          </Link>
          <LangSwitch />
        </div>
      </div>
    </footer>
  )
}
