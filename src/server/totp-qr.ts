import QRCode from 'qrcode'

// QR для приложения-аутентификатора рисуется на сервере: otpauth-URI с секретом не уходит в сторонние сервисы.
export function totpQrSvg(uri: string): Promise<string> {
  return QRCode.toString(uri, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#0B0C0A', light: '#FFFFFF' } })
}

// Для npm run owner:create: QR прямо в терминале, URI с секретом никуда не уходит.
export function totpQrTerminal(uri: string): Promise<string> {
  return QRCode.toString(uri, { type: 'terminal', small: true, errorCorrectionLevel: 'M' })
}

// Тот же секрет для ручного ввода, когда камеры нет.
export function totpSecret(uri: string): string {
  const url = new URL(uri)
  const secret = url.protocol === 'otpauth:' ? url.searchParams.get('secret') : null
  if (!secret) throw new Error('not an otpauth URI with secret')
  return secret.match(/.{1,4}/g)!.join(' ')
}
