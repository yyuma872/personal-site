// Минимальные типы Telegram.WebApp (то, что использует Mini App) и обёртки над ним.
// Данным initData на клиенте не верим: подпись проверяет сервер (src/server/tma-auth.ts).

export type ThemeParams = Record<string, string | undefined>

export type TgButton = {
  setText(text: string): void
  show(): void
  hide(): void
  enable(): void
  disable(): void
  showProgress(leaveActive?: boolean): void
  hideProgress(): void
  onClick(cb: () => void): void
  offClick(cb: () => void): void
  setParams?(p: { color?: string; text_color?: string }): void
}

export type TgBackButton = {
  show(): void
  hide(): void
  onClick(cb: () => void): void
  offClick(cb: () => void): void
}

export type WebApp = {
  initData: string
  themeParams: ThemeParams
  colorScheme?: 'dark' | 'light'
  MainButton: TgButton
  BackButton: TgBackButton
  ready(): void
  expand(): void
  // Bot API 7.7+: иначе жест перемотки или «вниз» может свернуть приложение.
  isVersionAtLeast?(version: string): boolean
  disableVerticalSwipes?(): void
  enableVerticalSwipes?(): void
  onEvent(event: string, cb: () => void): void
  offEvent(event: string, cb: () => void): void
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp }
  }
}

export const getWebApp = (): WebApp | undefined => (typeof window === 'undefined' ? undefined : window.Telegram?.WebApp)

// bg_color -> --tg-theme-bg-color. Настоящий SDK делает то же сам; повтор безвреден и нужен, когда тему шлёт мок или старый клиент.
export function applyTheme(tg: WebApp): void {
  const root = document.documentElement
  for (const [key, value] of Object.entries(tg.themeParams ?? {})) {
    if (value) root.style.setProperty(`--tg-theme-${key.replaceAll('_', '-')}`, value)
  }
  const scheme = tg.colorScheme ?? 'dark'
  root.setAttribute('data-theme', scheme)
  root.style.colorScheme = scheme
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

// 401 и 403 одинаково: «Нет доступа». 415 показывает текст ответа сервера (документы только через кабинет).
async function failure(status: number, body: unknown): Promise<ApiError> {
  if (status === 401 || status === 403) return new ApiError(status, 'Нет доступа')
  const text = typeof body === 'object' && body && 'error' in body && typeof body.error === 'string' ? body.error : ''
  if (status === 415 && text) return new ApiError(status, text)
  if (status === 413) return new ApiError(status, 'Файл больше 4 МБ')
  if (status === 429) return new ApiError(status, 'Слишком часто, подождите минуту')
  if (status === 503) return new ApiError(status, 'Сервис ещё не настроен')
  return new ApiError(status, 'Не получилось, попробуйте ещё раз')
}

export const SESSION_EXPIRED = 'Сеанс Telegram истёк. Закройте приложение и откройте снова.'

export async function api<T>(tg: WebApp, path: string, init: { method?: string; json?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `tma ${tg.initData}`,
      ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
  }).catch(() => {
    throw new ApiError(0, 'Нет связи, попробуйте ещё раз')
  })
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) throw await failure(res.status, body)
  return body as T
}

// Загрузка через XMLHttpRequest: fetch не отдаёт прогресс отправки.
export function uploadFile(tg: WebApp, file: File, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/tma/files')
    xhr.setRequestHeader('Authorization', `tma ${tg.initData}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress((e.loaded / e.total) * 100)
    }
    xhr.onerror = () => reject(new ApiError(0, 'Нет связи, попробуйте ещё раз'))
    xhr.onload = () => {
      let body: unknown = null
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        // тело не JSON: ответ разбираем по коду
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else failure(xhr.status, body).then(reject)
    }
    const form = new FormData()
    form.append('file', file)
    xhr.send(form)
  })
}
