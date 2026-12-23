import 'server-only'
import sharp from 'sharp'
import { sniffImage } from '@/lib/works'

export const MAX_COVER_WIDTH = 2400

// Обложка и скриншоты работ публичны: перекодируем на сервере (аудит 2b, L4).
// Без keepMetadata/withMetadata sharp не переносит EXIF, GPS, XMP и ICC в выход. rotate() до этого применяет
// ориентацию из EXIF, чтобы картинка не легла набок. Заодно файл с чужим содержимым за верной сигнатурой не пройдёт.
export async function toPublicWebp(bytes: Buffer): Promise<Buffer> {
  try {
    return await sharp(bytes, { failOn: 'error' })
      .rotate()
      .resize({ width: MAX_COVER_WIDTH, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer()
  } catch {
    throw new Error('не удалось прочитать картинку')
  }
}

const MAX_COVER_PIXELS = 40_000_000 // сжатая картинка на 2 МБ может развернуться в гигабайты

// Обложка трека: квадрат, лишнее по краям отрезается. Метаданные так же не переносятся.
// Картинка бывает из тегов чужого файла: только PNG, JPEG и WebP, без SVG и прочих форматов libvips.
export async function toCoverWebp(bytes: Buffer): Promise<Buffer> {
  if (!sniffImage(bytes)) throw new Error('формат картинки не поддерживается')
  return sharp(bytes, { failOn: 'error', limitInputPixels: MAX_COVER_PIXELS }).rotate().resize(800, 800, { fit: 'cover' }).webp({ quality: 82 }).toBuffer()
}
