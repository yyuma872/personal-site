import { NextResponse, type NextRequest } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { getSessionCookie } from 'better-auth/cookies'
import { routing } from './i18n/routing'
import { isForeignLocale } from './i18n/foreign-locale'

// Next 16: файл перехвата называется proxy.ts (раньше middleware.ts).
// Корень / уводит на локаль браузера, по умолчанию на ru. /de и другие чужие коды языка идут дальше без редиректа и дают 404.
const intl = createMiddleware(routing)

const DASHBOARD = /^\/dashboard(\/|$)/
const LOGIN = '/dashboard/login'

// Кабинет живёт вне [locale] и без next-intl. Здесь только быстрый путь: нет cookie сессии — на вход.
// Cookie не проверяется на подлинность: это делает requireOwner в каждой странице, action и route handler.
function dashboard(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (pathname !== LOGIN && !getSessionCookie(request)) {
    return NextResponse.redirect(new URL(LOGIN, request.url))
  }
  return NextResponse.next()
}

export default function proxy(request: NextRequest) {
  if (DASHBOARD.test(request.nextUrl.pathname)) return dashboard(request)
  if (isForeignLocale(request.nextUrl.pathname)) return NextResponse.next()
  return intl(request)
}

export const config = {
  // Всё, кроме /api, /trpc, /_next, /_vercel, /media (картинки работ), иконок (/icon, /apple-icon без расширения) и путей с точкой (файлы).
  matcher: '/((?!api|trpc|_next|_vercel|media|icon|apple-icon|.*\\..*).*)',
}
