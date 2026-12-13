import { defineRouting } from 'next-intl/routing'

// Новая локаль (например kk): добавить код сюда и файл messages/<код>.json.
export const routing = defineRouting({
  locales: ['ru', 'en'],
  defaultLocale: 'ru',
})
