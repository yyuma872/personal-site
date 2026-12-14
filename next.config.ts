import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // app/global-not-found.tsx: 404 для путей вне [locale] (/de). В Next 16 включается флагом.
  // serverActions.bodySizeLimit: загрузка обложки работы (до 4 МБ) идёт через server action, по умолчанию лимит 1 МБ.
  experimental: { globalNotFound: true, serverActions: { bodySizeLimit: '5mb' } },
}

export default createNextIntlPlugin()(nextConfig)
