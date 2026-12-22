// Криптография сейфа: только WebCrypto, только в браузере владельца. Сервер получает обёртки ключа и шифротекст.
// Ошибки намеренно без подробностей: в тексты исключений не должно попасть ничего расшифрованного.

export const MIN_ITERATIONS = 600_000
const MAX_ITERATIONS = 10_000_000 // выше сервер мог бы только подвесить вкладку
export const MIN_PASSWORD = 12
const BLOCK = 1024
const GCM_TAG = 16
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
// Входит в AAD: другой формат или чужое место шифротекста не расшифруются.
const FORMAT = 'personal-site/vault/1'

export type WrapKind = 'password' | 'recovery'
export type Wrap = { iterations: number; salt: string; iv: string; key: string }
export type Wraps = Record<WrapKind, Wrap>
export type Sealed = { iv: string; ciphertext: string }
export type SecretField = { id: string; label: string; value: string; secret: boolean }
export type SecretData = { title: string; fields: SecretField[]; notes: string }
/** Новые обёртки, код восстановления (показать один раз) и рабочий ключ. */
export type FreshVault = { wraps: Wraps; code: string; key: CryptoKey }

export class VaultError extends Error {
  code: 'wrong' | 'params' | 'corrupt' | 'short'
  constructor(code: VaultError['code']) {
    super(`vault: ${code}`)
    this.code = code
  }
}

type Bytes = Uint8Array<ArrayBuffer>
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes
const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n))

export function toB64(b: ArrayBuffer | Bytes): string {
  let s = ''
  for (const x of new Uint8Array(b)) s += String.fromCharCode(x)
  return btoa(s)
}
export const fromB64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

// Код восстановления: 160 бит, base32, 8 групп по 4 знака.
function newCode(): string {
  // 256 делится на 32: младшие 5 бит байта равномерны.
  const chars = [...random(32)].map((b) => BASE32[b & 31]).join('')
  return chars.match(/.{4}/g)!.join('-')
}
// 0, 1 и 8 в алфавите base32 нет: это неверно прочитанные O, I и B.
export const normalizeCode = (s: string) =>
  s.toUpperCase().replace(/[^A-Z0-9]/g, '').replaceAll('0', 'O').replaceAll('1', 'I').replaceAll('8', 'B')

const secretBytes = (kind: WrapKind, secret: string) => utf8(kind === 'password' ? secret.normalize('NFKC') : normalizeCode(secret))
const gcm = (iv: Bytes, place: string) => ({ name: 'AES-GCM', iv, additionalData: utf8(`${FORMAT}/${place}`) })

async function deriveKek(kind: WrapKind, secret: string, salt: Bytes, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', secretBytes(kind, secret), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey'])
}

async function wrap(vaultKey: CryptoKey, kind: WrapKind, secret: string): Promise<Wrap> {
  const salt = random(16)
  const iv = random(12)
  const kek = await deriveKek(kind, secret, salt, MIN_ITERATIONS)
  const key = await crypto.subtle.wrapKey('raw', vaultKey, kek, gcm(iv, `wrap/${kind}`))
  return { iterations: MIN_ITERATIONS, salt: toB64(salt), iv: toB64(iv), key: toB64(key) }
}

// Параметры приходят с сервера: слабые или битые отклоняются до вывода ключа.
function readWrap(w: Wrap) {
  try {
    const [salt, iv, key] = [fromB64(w.salt), fromB64(w.iv), fromB64(w.key)]
    if (Number.isInteger(w.iterations) && w.iterations >= MIN_ITERATIONS && w.iterations <= MAX_ITERATIONS && salt.length === 16 && iv.length === 12 && key.length === 32 + GCM_TAG)
      return { salt, iv, key, iterations: w.iterations }
  } catch {}
  throw new VaultError('params')
}

async function unwrap(wraps: Wraps, kind: WrapKind, secret: string, extractable: boolean): Promise<CryptoKey> {
  const { salt, iv, key, iterations } = readWrap(wraps[kind])
  const kek = await deriveKek(kind, secret, salt, iterations)
  try {
    return await crypto.subtle.unwrapKey('raw', key, kek, gcm(iv, `wrap/${kind}`), 'AES-GCM', extractable, ['encrypt', 'decrypt'])
  } catch {
    throw new VaultError('wrong')
  }
}

export const openVault = (wraps: Wraps, kind: WrapKind, secret: string) => unwrap(wraps, kind, secret, false)

// Байты ключа в JS не попадают: wrapKey читает извлекаемый ключ сам, наружу уходит неизвлекаемая копия.
async function wrapBoth(vaultKey: CryptoKey, password: string): Promise<FreshVault> {
  const code = newCode()
  const wraps = { password: await wrap(vaultKey, 'password', password), recovery: await wrap(vaultKey, 'recovery', code) }
  return { wraps, code, key: await openVault(wraps, 'password', password) }
}

const longEnough = (password: string) => [...password.normalize('NFKC')].length >= MIN_PASSWORD

export async function newVault(password: string): Promise<FreshVault> {
  if (!longEnough(password)) throw new VaultError('short')
  return wrapBoth(await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']), password)
}

/** Смена мастер-пароля: ключ сейфа и записи прежние, обёртки и код восстановления новые. */
export async function rewrapVault(wraps: Wraps, by: WrapKind, secret: string, password: string): Promise<FreshVault> {
  if (!longEnough(password)) throw new VaultError('short')
  return wrapBoth(await unwrap(wraps, by, secret, true), password)
}

// 4 байта длины, JSON, нули до целого числа блоков: размер шифротекста не выдаёт длину пароля.
export async function seal(key: CryptoKey, pageId: string, { title, fields, notes }: SecretData): Promise<Sealed> {
  const json = utf8(JSON.stringify({ title, fields, notes }))
  const plain = new Uint8Array(Math.ceil((4 + json.length) / BLOCK) * BLOCK)
  new DataView(plain.buffer).setUint32(0, json.length)
  plain.set(json, 4)
  const iv = random(12)
  const ciphertext = await crypto.subtle.encrypt(gcm(iv, `item/${pageId}`), key, plain)
  json.fill(0)
  plain.fill(0)
  return { iv: toB64(iv), ciphertext: toB64(ciphertext) }
}

export async function unseal(key: CryptoKey, pageId: string, sealed: Sealed): Promise<SecretData> {
  try {
    const plain = new Uint8Array(await crypto.subtle.decrypt(gcm(fromB64(sealed.iv), `item/${pageId}`), key, fromB64(sealed.ciphertext)))
    const length = new DataView(plain.buffer).getUint32(0)
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain.subarray(4, 4 + length))) as SecretData
    plain.fill(0)
    return data
  } catch {
    // Исходную ошибку не прикладываем: JSON.parse цитирует в сообщении разбираемый текст.
    throw new VaultError('corrupt')
  }
}
