// Заказ: ссылка в Telegram с готовым текстом. Форм на сайте нет.
export function buildOrderLink(username: string, text: string): string {
  return `https://t.me/${username}?text=${encodeURIComponent(text)}`
}

type MessageLabels = { intro: string; kind: string; name: string; task: string }

// t.me на ссылку длиннее ~4100 символов отвечает ошибкой 400. В ссылке русская буква занимает шесть символов.
const MESSAGE_MAX = 3950
export const ORDER_TASK_MAX = 450

// Готовое сообщение из полей формы: оно собирается в браузере и никуда, кроме Telegram, не уходит.
export function orderMessage(labels: MessageLabels, input: { kind: string; name: string; task: string }): string {
  const compose = (task: string) => [labels.intro, `${labels.kind}: ${input.kind}`, `${labels.name}: ${input.name.trim()}`, ...(task ? [`${labels.task}: ${task}`] : [])].join('\n')
  const task = input.task.trim()
  if (encodeURIComponent(compose(task)).length <= MESSAGE_MAX) return compose(task)
  // Поле ограничено по длине, сюда доходят только редкие символы: режем по целым знакам.
  const chars = [...task]
  while (chars.length && encodeURIComponent(compose(`${chars.join('')}…`)).length > MESSAGE_MAX) chars.pop()
  return compose(`${chars.join('')}…`)
}

// Счётчик нажатий: анонимный POST без тела. Ошибки глотаются, переход в Telegram не ждёт ответа.
const TRACK_URL = '/api/track/order'
export function trackOrderClick(): void {
  try {
    if (typeof navigator !== 'undefined' && navigator.sendBeacon?.(TRACK_URL)) return
    fetch(TRACK_URL, { method: 'POST', keepalive: true }).catch(() => {})
  } catch {}
}
