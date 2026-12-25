import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { CookieButton } from './CookieNotice'

// Подвал внутренних страниц. doc — под документами: настройки cookie и «На главную».
export async function SiteFooter({ doc = false }: { doc?: boolean }) {
  const t = await getTranslations('home.footer')
  const d = await getTranslations('docs')
  return (
    <footer className={doc ? 'ft doc' : 'ft'}>
      <span>{t('copy')}</span>
      <div>
        {!doc && (
          <>
            <Link className="lnk" href="/privacy" prefetch={false}>
              {t('privacy')}
            </Link>
            <Link className="lnk" href="/terms" prefetch={false}>
              {t('terms')}
            </Link>
          </>
        )}
        <CookieButton />
        {doc && (
          <Link className="lnk" href="/" prefetch={false}>
            {d('home')}
          </Link>
        )}
      </div>
    </footer>
  )
}
