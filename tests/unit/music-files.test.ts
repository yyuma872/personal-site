import { describe, expect, it } from 'vitest'
import { audioMime, sniffAudio, titleFromName, metaFromName } from '@/lib/music/files'

const bytes = (s: string) => Uint8Array.from(Buffer.from(s, 'latin1'))

describe('audioMime', () => {
  it.each([
    ['a.mp3', 'audio/mpeg', 'audio/mpeg'],
    ['a.MP3', '', 'audio/mpeg'],
    ['a.m4a', 'audio/x-m4a', 'audio/mp4'],
    ['a.mp4', 'video/mp4', 'audio/mp4'],
    ['a.flac', 'audio/x-flac', 'audio/flac'],
    ['a.wav', 'audio/x-wav', 'audio/wav'],
    ['a.ogg', 'application/ogg', 'audio/ogg'],
    ['a.opus', 'audio/opus', 'audio/ogg'],
    ['a.aac', 'audio/aacp', 'audio/aac'],
  ])('%s %s', (name, declared, mime) => {
    expect(audioMime(name, declared)).toBe(mime)
  })

  it.each([
    ['a.exe', 'audio/mpeg'],
    ['a', 'audio/mpeg'],
    ['a.mp3', 'text/html'],
    ['a.mp3', 'audio/flac'],
    ['mp3', ''],
  ])('отклоняет %s %s', (name, declared) => {
    expect(audioMime(name, declared)).toBeNull()
  })
})

describe('sniffAudio: первые байты подтверждают формат', () => {
  it.each([
    ['audio/mpeg', 'ID3\x04\x00'],
    ['audio/mpeg', '\xff\xfb\x90\x00'],
    ['audio/aac', '\xff\xf1\x50\x80'],
    ['audio/mp4', '\x00\x00\x00\x20ftypM4A '],
    ['audio/flac', 'fLaC\x00'],
    ['audio/flac', 'ID3\x03\x00'],
    ['audio/wav', 'RIFF\x24\x00\x00\x00WAVEfmt '],
    ['audio/ogg', 'OggS\x00'],
  ])('%s принимает своё', (mime, head) => {
    expect(sniffAudio(bytes(head), mime)).toBe(true)
  })

  it.each([
    ['audio/mpeg', '<!doctype html>'],
    ['audio/mpeg', '\xff\xf1\x50\x80'],
    ['audio/aac', '\xff\xfb\x90\x00'],
    ['audio/mp4', 'ftyp'],
    ['audio/flac', 'OggS'],
    ['audio/wav', 'RIFF\x24\x00\x00\x00WEBPVP8 '],
    ['audio/ogg', ''],
    ['text/html', 'ID3'],
  ])('%s отклоняет чужое', (mime, head) => {
    expect(sniffAudio(bytes(head), mime)).toBe(false)
  })
})

describe('titleFromName', () => {
  it('убирает расширение и не длиннее 200 символов', () => {
    expect(titleFromName('Кино - Группа крови.mp3')).toBe('Кино - Группа крови')
    expect(titleFromName('.mp3')).toBe('Без названия')
    expect(titleFromName('a'.repeat(300) + '.mp3')).toHaveLength(200)
  })
})

describe('metaFromName', () => {
  it('«Исполнитель - Название» из имени файла', () => {
    expect(metaFromName('Линия 9 - Город без карты.mp3')).toEqual({ artist: 'Линия 9', title: 'Город без карты' })
    expect(metaFromName('A - B - C.flac')).toEqual({ artist: 'A', title: 'B - C' })
    expect(metaFromName('Ночной-деплой.wav')).toEqual({ artist: '', title: 'Ночной-деплой' })
    expect(metaFromName(' - .mp3')).toEqual({ artist: '', title: '-' })
  })
})
