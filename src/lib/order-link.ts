// Заказ: ссылка в Telegram с готовым текстом. Форм на сайте нет.
export function buildOrderLink(username: string, text: string): string {
  return `https://t.me/${username}?text=${encodeURIComponent(text)}`
}

// Счётчик нажатий: анонимный POST без тела. Ошибки глотаются, переход в Telegram не ждёт ответа.
const TRACK_URL = '/api/track/order'
export function trackOrderClick(): void {
  try {
    if (typeof navigator !== 'undefined' && navigator.sendBeacon?.(TRACK_URL)) return
    fetch(TRACK_URL, { method: 'POST', keepalive: true }).catch(() => {})
  } catch {}
}
