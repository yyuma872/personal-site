import 'server-only'
import sharp from 'sharp'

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

// Обложка трека: квадрат, лишнее по краям отрезается. Метаданные так же не переносятся.
export async function toCoverWebp(bytes: Buffer): Promise<Buffer> {
  return sharp(bytes, { failOn: 'error' }).rotate().resize(800, 800, { fit: 'cover' }).webp({ quality: 82 }).toBuffer()
}
