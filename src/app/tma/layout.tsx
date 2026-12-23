import type { ReactNode } from 'react'
import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import { fontVariables } from '@/styles/fonts'
import '@/styles/tokens.css'
import '@/styles/globals.css'
import '@/styles/shell.css'
import '@/styles/player.css'
import '@/styles/tma.css'

// Третий корневой layout: Mini App владельца в Telegram, вне [locale], только на русском.
// SDK Telegram грузится здесь и больше нигде. beforeInteractive кладёт его в <head> до гидратации,
// как требует документация Telegram: SDK успевает прочитать initData из адреса до кода приложения.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  maximumScale: 1,
}

export const metadata: Metadata = {
  title: 'Mini App',
  robots: { index: false, follow: false },
}

export default function TmaLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={fontVariables}>
      <head>
        <meta name="color-scheme" content="dark light" />
      </head>
      <body>
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        {children}
      </body>
    </html>
  )
}
