import { z } from 'zod'

// Схема работает и в форме кабинета: без jitless zod пробует eval, и браузер пишет нарушение CSP.
z.config({ jitless: true })

// Общее для сервера и кабинета: правила полей, сигнатуры картинок, ключи хранилища.

export const WORK_TYPES = ['web', 'bot', 'app', 'panel'] as const
export type WorkType = (typeof WORK_TYPES)[number]
export const TYPE_LABEL: Record<WorkType, string> = { web: 'Сайт', bot: 'Telegram-бот', app: 'Mini App', panel: 'Веб-панель' }

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024
export const MEDIA_PREFIX = '/media/works/'
const KEY_PREFIX = 'public/works/'

const text = (max: number) => z.string().trim().min(1, 'заполните поле').max(max, `не длиннее ${max} знаков`)
const localized = (max: number) => z.object({ ru: text(max), en: text(max) })

// Ссылка только http(s): javascript: и data: на публичной странице недопустимы.
const link = z
  .string()
  .trim()
  .max(300)
  .nullish()
  .transform((v) => v || null)
  .pipe(z.url({ protocol: /^https?$/, error: 'ссылка должна начинаться с https://' }).nullable())

export const workInput = z.object({
  title: localized(80),
  summary: localized(280),
  type: z.enum(WORK_TYPES),
  year: z.number({ error: 'укажите год' }).int('укажите год').min(2000, 'год от 2000 до 2100').max(2100, 'год от 2000 до 2100'),
  stack: z.array(z.string().trim().min(1).max(32, 'пункт стека не длиннее 32 знаков')).max(12, 'не больше 12 пунктов стека'),
  link,
  showOnSite: z.boolean(),
})
export type WorkInput = z.input<typeof workInput>

export const workId = z.string().regex(/^[a-z0-9-]{1,40}$/, 'неверный id работы')

const COVER_ART: Record<WorkType, string> = { web: 'site-0', bot: 'chat-0', app: 'app-0', panel: 'panel-0' }
export const defaultCover = (type: WorkType): string => COVER_ART[type]
export const isMediaCover = (cover: string): boolean => cover.startsWith(MEDIA_PREFIX)

export type ImageKind = { mime: 'image/png' | 'image/jpeg' | 'image/webp'; ext: 'png' | 'jpg' | 'webp' }

// Тип только по первым байтам: расширению и заявленному типу не верим. SVG не принимаем (скрипты).
export function sniffImage(b: Uint8Array): ImageKind | null {
  const at = (i: number, s: number[]) => s.every((x, k) => b[i + k] === x)
  if (b.length >= 8 && at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: 'image/png', ext: 'png' }
  if (b.length >= 3 && at(0, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg' }
  if (b.length >= 12 && at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return { mime: 'image/webp', ext: 'webp' }
  return null
}

export const MEDIA_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }

const SEG = /^[a-z0-9-]+$/
const FILE = /^[a-z0-9-]+\.(png|jpg|webp)$/

// Путь запроса /media/works/<id>/<файл> → ключ хранилища. Любое отклонение (.., лишние сегменты, чужое расширение) даёт null.
export function mediaKeyFromPath(parts: string[]): string | null {
  if (parts.length !== 2 || !SEG.test(parts[0]) || !FILE.test(parts[1])) return null
  return `${KEY_PREFIX}${parts[0]}/${parts[1]}`
}

export const mediaKey = (id: string, uuid: string, ext: ImageKind['ext']) => `${KEY_PREFIX}${id}/${uuid}.${ext}`
export const mediaUrl = (id: string, uuid: string, ext: ImageKind['ext']) => `${MEDIA_PREFIX}${id}/${uuid}.${ext}`
