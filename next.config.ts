import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // app/global-not-found.tsx: 404 для путей вне [locale] (/de). В Next 16 включается флагом.
  experimental: { globalNotFound: true },
}

export default createNextIntlPlugin()(nextConfig)
