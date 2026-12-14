// Счётчик кликов «Заказать»: фильтр источника и лимит частоты. IP живёт только в памяти процесса.

type Limiter = { hit(key: string, now?: number): boolean; size(): number; reset(): void }

// Окно на ключ, ключи с истёкшим окном вычищаются, когда их набралось больше sweepAbove.
export function createRateLimiter({ limit, windowMs, sweepAbove = 1000 }: { limit: number; windowMs: number; sweepAbove?: number }): Limiter {
  const seen = new Map<string, { start: number; n: number }>()
  return {
    hit(key, now = Date.now()) {
      if (seen.size > sweepAbove) for (const [k, v] of seen) if (now - v.start >= windowMs) seen.delete(k)
      const e = seen.get(key)
      if (!e || now - e.start >= windowMs) {
        seen.set(key, { start: now, n: 1 })
        return true
      }
      return ++e.n <= limit
    },
    size: () => seen.size,
    reset: () => seen.clear(),
  }
}

// Источник по заголовку прокси. Без заголовка все делят один общий ключ.
export function sourceKey(headers: Headers): string {
  const ip = headers.get('x-forwarded-for')?.split(',')[0].trim() || headers.get('x-real-ip')?.trim()
  return ip || 'shared'
}

// Фильтр мусора, не защита: заголовки подделываются вне браузера.
export function isOwnRequest(headers: Headers): boolean {
  const fetchSite = headers.get('sec-fetch-site')
  if (fetchSite) return fetchSite === 'same-origin'
  const origin = headers.get('origin')
  const host = headers.get('x-forwarded-host') ?? headers.get('host')
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}
