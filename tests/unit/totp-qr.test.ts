import { describe, expect, it } from 'vitest'
import { totpQrSvg, totpQrTerminal, totpSecret } from '@/server/totp-qr'

const URI = 'otpauth://totp/%D0%9A%D0%B0%D0%B1%D0%B8%D0%BD%D0%B5%D1%82:owner%40test.local?secret=JBSWY3DPEHPK3PXP&issuer=%D0%9A%D0%B0%D0%B1%D0%B8%D0%BD%D0%B5%D1%82&digits=6&period=30'

describe('totpQrSvg', () => {
  it('рисует QR на сервере в SVG без внешних ресурсов и скриптов', async () => {
    const svg = await totpQrSvg(URI)
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('<path')
    expect(svg).not.toMatch(/<script|href=/i)
  })
})

describe('totpQrTerminal', () => {
  it('рисует QR для терминала: несколько строк из блочных символов, без самого URI', async () => {
    const qr = await totpQrTerminal(URI)
    expect(qr.split('\n').length).toBeGreaterThan(10)
    expect(qr).toMatch(/[█▀▄]/)
    expect(qr).not.toContain('JBSWY3DPEHPK3PXP')
  })
})

describe('totpSecret', () => {
  it('достаёт секрет для ручного ввода, группами по 4', () => {
    expect(totpSecret(URI)).toBe('JBSW Y3DP EHPK 3PXP')
  })

  it('на неверном URI бросает ошибку', () => {
    expect(() => totpSecret('https://example.com')).toThrow()
  })
})
