import { describe, expect, it } from 'vitest'
import { imageKey, imageUrl, parseImagePath, sniffImage } from '@/server/kb-image'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBP')])
const PID = '6f1c1f0e-3b8a-4c62-9f0e-6a2b1b7c9d10'
const IID = '0a1b2c3d-1111-4222-8333-444455556666'

describe('sniffImage', () => {
  it('узнаёт PNG, JPEG и WebP по первым байтам', () => {
    expect(sniffImage(PNG)).toBe('image/png')
    expect(sniffImage(JPG)).toBe('image/jpeg')
    expect(sniffImage(WEBP)).toBe('image/webp')
  })
  it('отвергает остальное: SVG, PDF, GIF, пусто', () => {
    for (const b of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '%PDF-1.7', 'GIF89a', '']) expect(sniffImage(Buffer.from(b))).toBeNull()
  })
})

describe('parseImagePath', () => {
  it('принимает pageId и uuid.webp', () => {
    expect(parseImagePath([PID, `${IID}.webp`])).toEqual({ pageId: PID, file: `${IID}.webp` })
  })
  it('отвергает обход пути, чужие расширения и лишние сегменты', () => {
    for (const p of [[PID], [PID, '..'], ['..', `${IID}.webp`], [PID, `${IID}.png`], [PID, `${IID}.webp`, 'x'], [PID, '../x.webp'], ['x', `${IID}.webp`], [PID, `${IID}.webp%2f..`]]) {
      expect(parseImagePath(p)).toBeNull()
    }
  })
})

describe('ключ и адрес', () => {
  it('ключ private/kb/<pageId>/<uuid>.webp, адрес /api/kb/images/<pageId>/<uuid>.webp', () => {
    expect(imageKey(PID, IID)).toBe(`private/kb/${PID}/${IID}.webp`)
    expect(imageUrl(PID, IID)).toBe(`/api/kb/images/${PID}/${IID}.webp`)
  })
})
