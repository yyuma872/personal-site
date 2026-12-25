import type { Metadata } from 'next'
import { Lost } from '@/components/pages/Lost'
import { LostShell } from '@/components/pages/LostShell'
import { BRAND } from '@/config/site'
import { geologica, robotoFlex } from '@/styles/public-fonts'
import ru from '../../messages/ru.json'
import '@/styles/site.css'
import '@/styles/pub.css'
import '@/styles/menu.css'

// Единая 404 (Next 16, experimental.globalNotFound): /de, /ru/нет-такой. Отдаётся статикой с кодом 404 и полным HTML.
// Корневой layout у сайта — [locale], поэтому обычный not-found.tsx при динамическом рендере уходит в «error shell» без HTML.
// Меню и окно cookie добавляет LostShell уже в браузере.
export const metadata: Metadata = { title: `${ru.notFound.title} · ${BRAND}` }

export default function GlobalNotFound() {
  return (
    <html lang="ru" data-theme="dark" className={`${geologica.variable} ${robotoFlex.variable}`}>
      <head>
        <meta name="theme-color" content="#050509" />
        <meta name="color-scheme" content="dark" />
      </head>
      <body>
        <LostShell />
        <Lost locale="ru" text={ru.notFound} />
      </body>
    </html>
  )
}
