import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import { commonHeaders, publicCsp, storageOrigin, tmaCsp } from './src/config/security-headers'

const isProd = process.env.NODE_ENV === 'production'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // e2e собирает вторую копию сайта с LEADS_STORE=on в свою папку (playwright.config.ts).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // В dev Next печатает аргументы server actions, а в них бывают пароль и код TOTP.
  logging: { serverFunctions: false },
  // app/global-not-found.tsx: 404 для путей вне [locale] (/de). В Next 16 включается флагом.
  // serverActions.bodySizeLimit: загрузка обложки работы (до 4 МБ) идёт через server action, по умолчанию лимит 1 МБ.
  // Английской версии больше нет. Перенаправления временные (307): язык могут вернуть, а постоянные браузер запоминает.
  async redirects() {
    return [
      { source: '/en/:path*', destination: '/ru/:path*', permanent: false },
      { source: '/files/resume-en.pdf', destination: '/files/resume-ru.pdf', permanent: false },
    ]
  },
  // Общие заголовки на всё. CSP публичной части только на страницах сайта: кабинет получает свой CSP с nonce в proxy.ts,
  // а /api/documents/[id] держит собственный `Content-Security-Policy: sandbox` (его нельзя перезаписывать), /files и /media отдают файлы.
  async headers() {
    return [
      { source: '/:path*', headers: commonHeaders(isProd) },
      {
        source: '/((?!dashboard|api|files|media|_next|tma(?:/|$)).*)',
        headers: [{ key: 'Content-Security-Policy', value: publicCsp(!isProd) }],
      },
      // Mini App Telegram: CSP с telegram.org и frame-ancestors для клиента Telegram. Origin хранилища берётся при сборке.
      { source: '/tma/:path*', headers: [{ key: 'Content-Security-Policy', value: tmaCsp(!isProd, storageOrigin(process.env)) }] },
    ]
  },
  // Экспорт Markdown (@blocknote/server-util) тянет @blocknote/react, которому нужен обычный react, а не его react-server сборка из route handler.
  serverExternalPackages: ['@blocknote/server-util', '@blocknote/core', '@blocknote/react'],
  experimental: { globalNotFound: true, serverActions: { bodySizeLimit: '5mb' } },
}

export default createNextIntlPlugin()(nextConfig)
