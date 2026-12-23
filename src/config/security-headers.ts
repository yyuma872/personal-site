// Заголовки безопасности. Модуль без зависимостей: его читают next.config.ts, proxy.ts и тесты.
//
// Публичные страницы статические (SSG), поэтому nonce для них невозможен (Next применяет nonce при рендере запроса).
// Бутстрап Next кладёт в HTML inline-скрипты `self.__next_f.push(...)` с содержимым, зависящим от страницы и сборки,
// и скрипт темы. Хэши этих скриптов в заголовке из next.config не заданы (конфиг читается до сборки HTML), поэтому
// для публичной части `script-src 'self' 'unsafe-inline'`. Остальное строго: свои источники, без eval, без чужих хостов,
// object-src none, frame-ancestors none. Публичная часть не принимает и не выводит HTML от пользователей.
//
// Кабинет динамический: proxy.ts выдаёт nonce на каждый запрос, и скрипты идут только с ним (strict-dynamic).

const join = (parts: string[]) => parts.join('; ')

// 'unsafe-eval' нужен только dev-режиму React (разбор стеков ошибок). В production его нет.
export function publicCsp(isDev: boolean): string {
  return join([
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    // Inline-стили: style-атрибуты компонентов и анимаций (motion).
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ])
}

// Origin хранилища для плеера: только при s3. Неверное или отсутствующее значение не роняет сборку и не попадает в CSP
// (маски и лишние символы тоже). Для /tma читается при сборке, для кабинета на каждый запрос.
export function storageOrigin(env: Record<string, string | undefined>): string | undefined {
  if (env.STORAGE_DRIVER !== 's3' || !env.S3_ENDPOINT) return
  try {
    const { origin } = new URL(env.S3_ENDPOINT)
    return /^https?:\/\/([a-z0-9.-]+|\[[0-9a-f:]+\])(:\d+)?$/.test(origin) ? origin : undefined
  } catch {
    return
  }
}

// Плеер: звук идёт со своего origin или по подписанному адресу хранилища; туда же fetch (волна) и PUT (загрузка).
const media = (origin?: string) => [`media-src 'self' blob:${origin ? ` ${origin}` : ''}`, `connect-src 'self'${origin ? ` ${origin}` : ''}`]

// Mini App (/tma): тот же статический CSP, плюс SDK с telegram.org и показ внутри клиента Telegram (frame-ancestors).
// Данные уходят только на свой origin; initData уходит заголовком Authorization на /api/tma/*.
export function tmaCsp(isDev: boolean, storage?: string): string {
  const [mediaSrc, connectSrc] = media(storage)
  return `${publicCsp(isDev)}; ${mediaSrc}`
    .replace("connect-src 'self'", connectSrc)
    .replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' https://telegram.org")
    .replace("frame-ancestors 'none'", 'frame-ancestors https://web.telegram.org https://*.telegram.org')
}

export function dashboardCsp(nonce: string, isDev: boolean, storage?: string): string {
  return join([
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    ...media(storage),
    // Предпросмотр PDF: iframe на /api/documents/[id], у ответа свой `Content-Security-Policy: sandbox`.
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ])
}

export function commonHeaders(isProd: boolean): { key: string; value: string }[] {
  return [
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    // Только production: на http://localhost HSTS закрепил бы https для всего localhost в браузере разработчика.
    ...(isProd ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
  ]
}
