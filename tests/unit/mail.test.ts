import { describe, expect, it } from 'vitest'
import { mailMode } from '@/server/mail-mode'

const local = { BETTER_AUTH_URL: 'http://localhost:3000' }

describe('mailMode', () => {
  it('SMTP нужен вместе с отправителем', () => {
    expect(mailMode({ ...local })).toBe('off')
    expect(mailMode({ ...local, SMTP_URL: 'smtps://h' })).toBe('off')
    expect(mailMode({ ...local, SMTP_URL: 'smtps://h', MAIL_FROM: 'a@b.co' })).toBe('smtp')
  })
  it('запись в файл только на localhost и не на Vercel; она сильнее SMTP', () => {
    const capture = { MAIL_CAPTURE_FILE: '/tmp/m.txt', SMTP_URL: 'smtps://h', MAIL_FROM: 'a@b.co' }
    expect(mailMode({ ...local, ...capture })).toBe('file')
    expect(mailMode({ BETTER_AUTH_URL: 'http://127.0.0.1:3000', MAIL_CAPTURE_FILE: '/tmp/m' })).toBe('file')
    expect(mailMode({ ...local, ...capture, VERCEL: '1' })).toBe('smtp')
    expect(mailMode({ BETTER_AUTH_URL: 'https://site.example', MAIL_CAPTURE_FILE: '/tmp/m' })).toBe('off')
    expect(mailMode({ BETTER_AUTH_URL: 'https://localhost.evil.example', MAIL_CAPTURE_FILE: '/tmp/m' })).toBe('off')
  })
})
