import 'server-only'
import sharp from 'sharp'

// Квадратный PNG заданной стороны: картинка вписывается целиком, поля прозрачные. Метаданные sharp не переносит.
export async function toIconPng(bytes: Buffer, size: number): Promise<Buffer> {
  return sharp(bytes, { failOn: 'error', limitInputPixels: 40_000_000 })
    .rotate()
    .ensureAlpha()
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
}
