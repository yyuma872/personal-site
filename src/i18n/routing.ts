import { defineRouting } from 'next-intl/routing'

// Сайт только на русском (решение владельца 2026-12-24), старые /en/… уводит на /ru/… next.config.ts.
// Новая локаль (например kk): добавить код сюда и файл messages/<код>.json.
export const routing = defineRouting({
  locales: ['ru'],
  defaultLocale: 'ru',
  // Без cookie NEXT_LOCALE: язык живёт в URL (политика без cookie).
  localeCookie: false,
})
