// Клавиши плеера: пробел, стрелки, N и P. Чистый модуль, его берёт и Mini App.
export type PlayerKey = 'toggle' | 'forward' | 'back' | 'next' | 'prev'

const KEYS: Record<string, PlayerKey> = { Space: 'toggle', ArrowRight: 'forward', ArrowLeft: 'back', KeyN: 'next', KeyP: 'prev' }

export function hotkey(e: { code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): PlayerKey | null {
  return e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ? null : (KEYS[e.code] ?? null)
}

// Где клавиша занята своим делом: поля, редактор, сейф, ползунки, кнопки и открытые окна (кроме самого плеера).
const BUSY = 'input, textarea, select, button, a[href], summary, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="textbox"], [role="menu"], [role="listbox"], .bn-container, [data-secret], [data-secret-locked], [data-secret-failed], .v-form'
const DIALOG = 'dialog[open], [role="alertdialog"], [role="dialog"]:not([data-player-full])'

export const keyIsBusy = (target: EventTarget | null) => (target instanceof Element && !!target.closest(BUSY)) || !!document.querySelector(DIALOG)
