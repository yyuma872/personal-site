import { defineRouting } from 'next-intl/routing'

// Новая локаль (например kk): добавить код сюда и файл messages/<код>.json.
export const routing = defineRouting({
  locales: ['ru', 'en'],
  defaultLocale: 'ru',
  // Без cookie NEXT_LOCALE: язык живёт в URL, корень / выбирает по accept-language (политика без cookie).
  localeCookie: false,
})
