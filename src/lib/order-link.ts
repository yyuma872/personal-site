// Заказ: ссылка в Telegram с готовым текстом. Форм на сайте нет.
export function buildOrderLink(username: string, text: string): string {
  return `https://t.me/${username}?text=${encodeURIComponent(text)}`
}

type MessageLabels = { intro: string; kind: string; name: string; task: string }

// Готовое сообщение из полей формы: оно собирается в браузере и никуда, кроме Telegram, не уходит.
export function orderMessage(labels: MessageLabels, input: { kind: string; name: string; task: string }): string {
  const task = input.task.trim()
  return [labels.intro, `${labels.kind}: ${input.kind}`, `${labels.name}: ${input.name.trim()}`, ...(task ? [`${labels.task}: ${task}`] : [])].join('\n')
}

// Счётчик нажатий: анонимный POST без тела. Ошибки глотаются, переход в Telegram не ждёт ответа.
const TRACK_URL = '/api/track/order'
export function trackOrderClick(): void {
  try {
    if (typeof navigator !== 'undefined' && navigator.sendBeacon?.(TRACK_URL)) return
    fetch(TRACK_URL, { method: 'POST', keepalive: true }).catch(() => {})
  } catch {}
}
