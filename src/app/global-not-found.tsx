import type { Metadata } from 'next'
import Link from 'next/link'
import { ThemeScript } from '@/components/theme/ThemeScript'
import { THEME_BG } from '@/components/theme/theme'
import { NotFoundView } from '@/components/not-found/NotFoundView'
import { BRAND } from '@/config/site'
import { fontVariables } from '@/styles/fonts'
import ru from '../../messages/ru.json'
import en from '../../messages/en.json'
import '@/styles/tokens.css'
import '@/styles/globals.css'

// Единая 404 (Next 16, experimental.globalNotFound): /de, /ru/нет-такой, /en/a/b. Отдаётся статикой с кодом 404 и полным HTML.
// Корневой layout у сайта — [locale], поэтому обычный not-found.tsx при динамическом рендере уходит в «error shell» без HTML.
// Язык берётся из пути до отрисовки: /en/… — английский, остальное — русский. Меню и футера нет: им нужна локаль из [locale].
export const metadata: Metadata = { title: `${ru.notFound.title} · ${BRAND}` }

const PICK_LANG = `(function(){var en=/^\\/en(\\/|$)/.test(location.pathname);document.documentElement.lang=en?'en':'ru';if(en)document.title=${JSON.stringify(`${en.notFound.title} · ${BRAND}`)}})()`

const LOCALES = [
  ['ru', ru.notFound],
  ['en', en.notFound],
] as const

const hl = (s: string) => {
  const [a, b, c] = s.split(/<hl>|<\/hl>/)
  return (
    <>
      {a}
      <em className="hl">{b}</em>
      {c}
    </>
  )
}

export default function GlobalNotFound() {
  return (
    <html lang="ru" className={fontVariables} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content={THEME_BG.dark} />
        <meta name="color-scheme" content="dark light" />
        <ThemeScript />
        <script dangerouslySetInnerHTML={{ __html: PICK_LANG }} />
      </head>
      <body>
        <header className="nf-top">
          <div className="wrap">
            <Link href="/" prefetch={false}>{BRAND}</Link>
          </div>
        </header>
        {LOCALES.map(([lang, t]) => (
          <div key={lang} data-nf-lang={lang} lang={lang}>
            <NotFoundView
              label={t.label}
              title={hl(t.h1)}
              lead={<p>{t.lead}</p>}
              actions={
                <>
                  <Link className="btn btn-primary" href={`/${lang}`} prefetch={false}>{t.home}</Link>
                  <Link className="link mono-link" href={`/${lang}/portfolio`} prefetch={false}>{t.works}</Link>
                </>
              }
            />
          </div>
        ))}
      </body>
    </html>
  )
}
