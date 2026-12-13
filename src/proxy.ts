import { NextResponse, type NextRequest } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { routing } from './i18n/routing'
import { isForeignLocale } from './i18n/foreign-locale'

// Next 16: файл перехвата называется proxy.ts (раньше middleware.ts).
// Корень / уводит на локаль браузера, по умолчанию на ru. /de и другие чужие коды языка идут дальше без редиректа и дают 404.
const intl = createMiddleware(routing)

export default function proxy(request: NextRequest) {
  if (isForeignLocale(request.nextUrl.pathname)) return NextResponse.next()
  return intl(request)
}

export const config = {
  // Всё, кроме /api, /trpc, /_next, /_vercel, иконок (/icon, /apple-icon без расширения) и путей с точкой (файлы).
  matcher: '/((?!api|trpc|_next|_vercel|icon|apple-icon|.*\\..*).*)',
}
