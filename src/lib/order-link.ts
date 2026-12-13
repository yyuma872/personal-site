// Заказ: ссылка в Telegram с готовым текстом. Форм на сайте нет.
export function buildOrderLink(username: string, text: string): string {
  return `https://t.me/${username}?text=${encodeURIComponent(text)}`
}

// Счётчик нажатий. Пока заглушка без сети; в этапе 2b станет вызовом API.
export function trackOrderClick(): void {}
