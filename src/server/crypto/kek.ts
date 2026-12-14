export const KEY_BYTES = 32

// Строгий base64: Buffer.from(…, 'base64') молча пропускает чужие символы, поэтому сверяем обратным кодированием.
export function decodeKek(value: string): Buffer | null {
  const key = Buffer.from(value, 'base64')
  if (key.length !== KEY_BYTES || key.toString('base64') !== value) return null
  return key
}
