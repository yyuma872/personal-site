import { sign } from '@tma.js/init-data-node'
import { describe, expect, it } from 'vitest'
import { parseInboxFile } from '@/server/inbox-file'
import { TmaAuthError, verifyTma } from '@/server/tma-auth'

const TOKEN = '123456:TEST-TOKEN-abcdefghijklmnop'
const OWNER = 42
const user = (id: number) => ({ id, first_name: 'X' })
const header = (id = OWNER, authDate = new Date(), token = TOKEN) =>
  `tma ${sign({ user: user(id), query_id: 'q' }, token, authDate)}`
const statusOf = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof TmaAuthError) return e.status
    throw e
  }
  return 200
}

describe('verifyTma', () => {
  it('валидная подпись владельца: возвращает id', () => {
    expect(verifyTma(header(), TOKEN, OWNER)).toBe(OWNER)
  })
  it('нет заголовка или не та схема: 401', () => {
    expect(statusOf(() => verifyTma(null, TOKEN, OWNER))).toBe(401)
    expect(statusOf(() => verifyTma('Bearer abc', TOKEN, OWNER))).toBe(401)
    expect(statusOf(() => verifyTma('tma ', TOKEN, OWNER))).toBe(401)
  })
  it('подпись чужим токеном: 401', () => {
    expect(statusOf(() => verifyTma(header(OWNER, new Date(), '999999:OTHER-TOKEN-abcdefghij'), TOKEN, OWNER))).toBe(401)
  })
  it('подмена user.id после подписи: 401', () => {
    const h = header(7).replace(/%22id%22%3A7/, '%22id%22%3A42')
    expect(h).not.toBe(header(7))
    expect(statusOf(() => verifyTma(h, TOKEN, OWNER))).toBe(401)
  })
  it('auth_date старше часа: 401', () => {
    expect(statusOf(() => verifyTma(header(OWNER, new Date(Date.now() - 3601_000)), TOKEN, OWNER))).toBe(401)
    expect(statusOf(() => verifyTma(header(OWNER, new Date(Date.now() - 3000_000)), TOKEN, OWNER))).toBe(200)
  })
  it('валидная подпись, чужой id: 403', () => {
    expect(statusOf(() => verifyTma(header(7), TOKEN, OWNER))).toBe(403)
  })
  it('нет токена или OWNER_TG_ID: 503', () => {
    expect(statusOf(() => verifyTma(header(), undefined, OWNER))).toBe(503)
    expect(statusOf(() => verifyTma(header(), TOKEN, undefined))).toBe(503)
  })
})

describe('parseInboxFile', () => {
  const U = '3f2b8c1e-5a4d-4e9b-8c7a-1d2e3f4a5b6c'
  it('принимает uuid с расширением и без', () => {
    expect(parseInboxFile([`${U}.txt`])).toBe(`private/inbox/${U}.txt`)
    expect(parseInboxFile([U])).toBe(`private/inbox/${U}`)
  })
  it('отвергает обход пути, лишние сегменты и чужие имена', () => {
    for (const s of [['..', U], [`${U}.txt`, 'x'], ['..%2f..%2fetc'], ['../x'], [`${U}/../x`], ['readme.txt'], [`${U}.tar.gz`], [`${U}.`], [''], []]) {
      expect(parseInboxFile(s)).toBeNull()
    }
  })
})
