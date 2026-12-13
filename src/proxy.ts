import createMiddleware from 'next-intl/middleware'
import { routing } from './i18n/routing'

// Next 16: файл перехвата называется proxy.ts (раньше middleware.ts).
// Корень / уводит на локаль браузера, по умолчанию на ru.
export default createMiddleware(routing)

export const config = {
  // Всё, кроме /api, /trpc, /_next, /_vercel и путей с точкой (файлы).
  matcher: '/((?!api|trpc|_next|_vercel|.*\\..*).*)',
}
