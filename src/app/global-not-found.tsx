import type { Metadata } from 'next'
import { Lost } from '@/components/pages/Lost'
import { LostShell } from '@/components/pages/LostShell'
import { BRAND } from '@/config/site'
import { geologica, robotoFlex } from '@/styles/public-fonts'
import ru from '../../messages/ru.json'
import en from '../../messages/en.json'
import '@/styles/site.css'
import '@/styles/pub.css'
import '@/styles/menu.css'

// Единая 404 (Next 16, experimental.globalNotFound): /de, /ru/нет-такой, /en/a/b. Отдаётся статикой с кодом 404 и полным HTML.
// Корневой layout у сайта — [locale], поэтому обычный not-found.tsx при динамическом рендере уходит в «error shell» без HTML.
// Язык берётся из пути до отрисовки: /en/… — английский, остальное — русский. Меню и окно cookie добавляет LostShell уже в браузере.
export const metadata: Metadata = { title: `${ru.notFound.title} · ${BRAND}` }

const PICK_LANG = `(function(){var en=/^\\/en(\\/|$)/.test(location.pathname);document.documentElement.lang=en?'en':'ru';if(en)document.title=${JSON.stringify(`${en.notFound.title} · ${BRAND}`)}})()`

const LOCALES = [
  ['ru', ru.notFound],
  ['en', en.notFound],
] as const

export default function GlobalNotFound() {
  return (
    <html lang="ru" data-theme="dark" className={`${geologica.variable} ${robotoFlex.variable}`} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#050509" />
        <meta name="color-scheme" content="dark" />
        <script dangerouslySetInnerHTML={{ __html: PICK_LANG }} />
      </head>
      <body>
        <LostShell />
        {LOCALES.map(([lang, t]) => (
          <div key={lang} data-nf-lang={lang} lang={lang}>
            <Lost locale={lang} text={t} />
          </div>
        ))}
      </body>
    </html>
  )
}
