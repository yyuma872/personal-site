import { MAX_TEXT } from './types'

// Тип по расширению; заявленный браузером тип либо пуст, либо из тех же, что у этого расширения.
const MP4 = ['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'video/mp4']
const OGG = ['audio/ogg', 'audio/opus', 'application/ogg']
const TYPES: Record<string, [mime: string, declared: string[]]> = {
  mp3: ['audio/mpeg', ['audio/mpeg', 'audio/mp3']],
  m4a: ['audio/mp4', MP4],
  mp4: ['audio/mp4', MP4],
  flac: ['audio/flac', ['audio/flac', 'audio/x-flac']],
  wav: ['audio/wav', ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave']],
  ogg: ['audio/ogg', OGG],
  opus: ['audio/ogg', OGG],
  aac: ['audio/aac', ['audio/aac', 'audio/aacp', 'audio/x-aac', 'audio/vnd.dlna.adts']],
}

export function audioMime(name: string, declared: string): string | null {
  const dot = name.lastIndexOf('.')
  const type = dot < 0 ? undefined : TYPES[name.slice(dot + 1).toLowerCase()]
  return type && (!declared || type[1].includes(declared.toLowerCase())) ? type[0] : null
}

// Файл из Telegram: имя и тип бывают не те или пустые. Кандидаты по типу и по расширению, дальше решает sniffAudio.
export function audioCandidates(name: string, declared: string): string[] {
  const type = declared.toLowerCase()
  const generic = !type || type === 'application/octet-stream'
  if (!generic && !type.startsWith('audio/') && type !== 'application/ogg') return []
  const byType = Object.values(TYPES).find(([, list]) => !generic && list.includes(type))?.[0]
  // .mp4 без аудиотипа это обычно видео.
  const byName = generic && /\.mp4$/i.test(name) ? null : audioMime(name, '')
  return [...new Set([byType, byName].filter((m): m is string => !!m))]
}

export const titleFromName = (name: string) => name.replace(/\.[^.]*$/, '').trim().slice(0, MAX_TEXT) || 'Без названия'

const at = (b: Uint8Array, text: string, offset = 0) => [...text].every((c, i) => b[offset + i] === c.charCodeAt(0))

// Первые байты (достаточно 12). ID3 в начале бывает у mp3, aac и изредка flac.
export function sniffAudio(b: Uint8Array, mime: string): boolean {
  switch (mime) {
    case 'audio/mpeg': // кадр MPEG: синхрослово и слой не 0
      return at(b, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0)
    case 'audio/aac': // ADTS: слой всегда 0
      return at(b, 'ID3') || (b[0] === 0xff && (b[1] & 0xf6) === 0xf0)
    case 'audio/mp4':
      return at(b, 'ftyp', 4)
    case 'audio/flac':
      return at(b, 'fLaC') || at(b, 'ID3')
    case 'audio/wav':
      return at(b, 'RIFF') && at(b, 'WAVE', 8)
    case 'audio/ogg':
      return at(b, 'OggS')
    default:
      return false
  }
}

// Без тегов: имя файла вида «Исполнитель - Название».
export function metaFromName(name: string): { artist: string; title: string } {
  const [artist, ...rest] = titleFromName(name).split(' - ')
  const title = rest.join(' - ').trim()
  return title && artist.trim() ? { artist: artist.trim(), title } : { artist: '', title: titleFromName(name) }
}
