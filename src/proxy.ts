import { NextResponse, type NextRequest } from 'next/server'
import createMiddleware from 'next-intl/middleware'
import { getSessionCookie } from 'better-auth/cookies'
import { routing } from './i18n/routing'
import { isForeignLocale } from './i18n/foreign-locale'
import { dashboardCsp, storageOrigin } from './config/security-headers'

// Next 16: файл перехвата называется proxy.ts (раньше middleware.ts).
// Корень / уводит на локаль браузера, по умолчанию на ru. /de и другие чужие коды языка идут дальше без редиректа и дают 404.
const intl = createMiddleware(routing)

const DASHBOARD = /^\/dashboard(\/|$)/
const LOGIN = '/dashboard/login'

// Кабинет живёт вне [locale] и без next-intl. Здесь быстрый путь (нет cookie сессии — на вход) и CSP с nonce.
// Cookie не проверяется на подлинность: это делает requireOwner в каждой странице, action и route handler.
// Nonce уходит и в запрос (Next берёт его оттуда для своих скриптов, x-nonce читает ThemeScript), и в ответ.
function dashboard(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (pathname !== LOGIN && !getSessionCookie(request)) {
    return NextResponse.redirect(new URL(LOGIN, request.url))
  }
  const nonce = btoa(crypto.randomUUID())
  const csp = dashboardCsp(nonce, process.env.NODE_ENV === 'development', storageOrigin(process.env))
  const headers = new Headers(request.headers)
  headers.set('x-nonce', nonce)
  headers.set('content-security-policy', csp)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('content-security-policy', csp)
  return response
}

export default function proxy(request: NextRequest) {
  if (DASHBOARD.test(request.nextUrl.pathname)) return dashboard(request)
  // Чужая локаль — сразу общая 404: глубокий путь вроде /fr/portfolio/w1 иначе дошёл бы до страницы работы.
  const { pathname } = request.nextUrl
  if (isForeignLocale(pathname)) return NextResponse.rewrite(new URL(`/${pathname.split('/')[1]}`, request.url))
  return intl(request)
}

export const config = {
  // Всё, кроме /api, /tma (Mini App вне [locale], только ru), /trpc, /_next, /_vercel, /media (картинки работ), иконок (/icon, /apple-icon без расширения) и путей с точкой (файлы).
  matcher: '/((?!api|trpc|_next|_vercel|media|tma(?:/|$)|icon|apple-icon|.*\\..*).*)',
}
