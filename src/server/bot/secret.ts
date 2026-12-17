import { createHash, timingSafeEqual } from 'node:crypto'

// Сравнение секретов за постоянное время: хэшируем, чтобы длины совпали.
export function secretEquals(given: string, expected: string): boolean {
  const h = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(h(given), h(expected))
}
