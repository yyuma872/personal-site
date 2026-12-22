import { beforeAll, describe, expect, it } from 'vitest'
import { fromB64, MIN_ITERATIONS, newVault, normalizeCode, openVault, rewrapVault, seal, toB64, unseal, type SecretData } from '@/lib/vault/crypto'

const PASSWORD = 'верный пароль сейфа 42'
const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const data: SecretData = { title: 'Банк CANARY', fields: [{ id: 'f1', label: 'Пароль', value: 'p@ss-CANARY-🔑', secret: true }], notes: 'строка 1\nстрока 2' }

let vault: Awaited<ReturnType<typeof newVault>>
beforeAll(async () => {
  vault = await newVault(PASSWORD)
})

// Меняет один бит: base64 остаётся правильным, содержимое нет.
const flip = (b64: string, at = 0) => {
  const b = fromB64(b64)
  b[at] ^= 1
  return toB64(b)
}

describe('обёртки ключа сейфа', () => {
  it('ключ из пароля и из кода восстановления один и тот же, не извлекается', async () => {
    const byPassword = await openVault(vault.wraps, 'password', PASSWORD)
    const byCode = await openVault(vault.wraps, 'recovery', vault.code)
    const sealed = await seal(byPassword, ID, data)
    expect(await unseal(byCode, ID, sealed)).toEqual(data)
    for (const k of [vault.key, byPassword, byCode]) {
      expect(k.extractable).toBe(false)
      expect([...k.usages].sort()).toEqual(['decrypt', 'encrypt'])
      await expect(crypto.subtle.exportKey('raw', k)).rejects.toThrow()
    }
  })

  it('параметры: 600 000 итераций, соли по 16 байт и IV разные, в обёртках нет пароля и кода', () => {
    const { password, recovery } = vault.wraps
    expect(MIN_ITERATIONS).toBe(600_000)
    for (const w of [password, recovery]) {
      expect(w.iterations).toBe(MIN_ITERATIONS)
      expect(fromB64(w.salt)).toHaveLength(16)
      expect(fromB64(w.iv)).toHaveLength(12)
      expect(fromB64(w.key)).toHaveLength(48)
    }
    expect(password.salt).not.toBe(recovery.salt)
    expect(password.iv).not.toBe(recovery.iv)
    expect(JSON.stringify(vault.wraps)).not.toContain(vault.code)
  })

  it('код восстановления: base32 группами по 4, 160 бит, каждый раз новый; ввод терпит регистр, пробелы и похожие знаки', async () => {
    expect(vault.code).toMatch(/^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/)
    expect((await newVault(PASSWORD)).code).not.toBe(vault.code)
    expect(normalizeCode(' abcd-0189 ')).toBe('ABCDOIB9')
    const typed = vault.code.toLowerCase().replaceAll('-', ' ')
    await expect(openVault(vault.wraps, 'recovery', typed)).resolves.toBeDefined()
  })

  it('неверный пароль и неверный код: wrong', async () => {
    await expect(openVault(vault.wraps, 'password', PASSWORD + '!')).rejects.toMatchObject({ code: 'wrong' })
    await expect(openVault(vault.wraps, 'recovery', 'AAAA-AAAA')).rejects.toMatchObject({ code: 'wrong' })
    await expect(openVault(vault.wraps, 'recovery', PASSWORD)).rejects.toMatchObject({ code: 'wrong' })
  })

  it('одинаково набранный пароль подходит в любой форме Unicode', async () => {
    const v = await newVault('ёжик и йогурт 12'.normalize('NFD'))
    await expect(openVault(v.wraps, 'password', 'ёжик и йогурт 12'.normalize('NFC'))).resolves.toBeDefined()
  })

  it.each([1, 1000, 599_999, 10_000_001, 600_000.5, Number.NaN, '600000'])('подменённое число итераций %s отклоняется до вывода ключа', async (iterations) => {
    const wraps = { ...vault.wraps, password: { ...vault.wraps.password, iterations: iterations as number } }
    await expect(openVault(wraps, 'password', PASSWORD)).rejects.toMatchObject({ code: 'params' })
    await expect(rewrapVault(wraps, 'password', PASSWORD, 'новый пароль сейфа')).rejects.toMatchObject({ code: 'params' })
  })

  it('подмена соли, IV, ключа и перестановка обёрток не открывают сейф', async () => {
    const w = vault.wraps.password
    for (const bad of [{ ...w, salt: flip(w.salt) }, { ...w, iv: flip(w.iv) }, { ...w, key: flip(w.key) }, { ...w, key: flip(w.key, 47) }])
      await expect(openVault({ ...vault.wraps, password: bad }, 'password', PASSWORD)).rejects.toMatchObject({ code: 'wrong' })
    await expect(openVault({ password: vault.wraps.recovery, recovery: w }, 'recovery', PASSWORD)).rejects.toMatchObject({ code: 'wrong' })
    for (const bad of [{ ...w, salt: 'AAAA' }, { ...w, iv: '' }, { ...w, key: '%%%' }])
      await expect(openVault({ ...vault.wraps, password: bad }, 'password', PASSWORD)).rejects.toMatchObject({ code: 'params' })
  })

  it('короткий мастер-пароль не принимается ни при создании, ни при смене', async () => {
    await expect(newVault('одиннадцать')).rejects.toMatchObject({ code: 'short' })
    await expect(rewrapVault(vault.wraps, 'password', PASSWORD, 'короткий')).rejects.toMatchObject({ code: 'short' })
  })
})

describe('смена мастер-пароля', () => {
  it.each(['password', 'recovery'] as const)('через %s: записи читаются прежние, старые пароль и код больше не подходят', async (by) => {
    const sealed = await seal(vault.key, ID, data)
    const next = await rewrapVault(vault.wraps, by, by === 'password' ? PASSWORD : vault.code, 'совсем новый пароль')
    expect(next.code).not.toBe(vault.code)
    expect(await unseal(await openVault(next.wraps, 'password', 'совсем новый пароль'), ID, sealed)).toEqual(data)
    expect(await unseal(await openVault(next.wraps, 'recovery', next.code), ID, sealed)).toEqual(data)
    await expect(openVault(next.wraps, 'password', PASSWORD)).rejects.toMatchObject({ code: 'wrong' })
    await expect(openVault(next.wraps, 'recovery', vault.code)).rejects.toMatchObject({ code: 'wrong' })
    expect(next.key.extractable).toBe(false)
  })

  it('неверный текущий пароль ничего не выдаёт', async () => {
    await expect(rewrapVault(vault.wraps, 'password', 'не тот пароль сейфа', 'совсем новый пароль')).rejects.toMatchObject({ code: 'wrong' })
  })
})

describe('записи', () => {
  it('раунд-трип, новый IV на каждое сохранение', async () => {
    const a = await seal(vault.key, ID, data)
    const b = await seal(vault.key, ID, data)
    expect(await unseal(vault.key, ID, a)).toEqual(data)
    expect(fromB64(a.iv)).toHaveLength(12)
    expect(a.iv).not.toBe(b.iv)
    expect(a.ciphertext).not.toBe(b.ciphertext)
  })

  it('открытого текста в шифротексте нет, длина кратна 1 КБ и не выдаёт размер', async () => {
    const small = await seal(vault.key, ID, { title: '', fields: [], notes: '' })
    const more = await seal(vault.key, ID, data)
    const big = await seal(vault.key, ID, { ...data, notes: 'x'.repeat(1024) })
    expect(fromB64(small.ciphertext)).toHaveLength(1024 + 16)
    expect(fromB64(more.ciphertext)).toHaveLength(1024 + 16)
    expect(fromB64(big.ciphertext)).toHaveLength(2048 + 16)
    expect(Buffer.from(more.ciphertext, 'base64').includes('CANARY')).toBe(false)
  })

  it('граница блока: любая длина рядом с 1 КБ читается обратно', async () => {
    for (let n = 960; n < 1030; n += 3) {
      const d = { title: '', fields: [], notes: 'x'.repeat(n) }
      expect(await unseal(vault.key, ID, await seal(vault.key, ID, d))).toEqual(d)
    }
  })

  it('подмена шифротекста, метки, IV и id страницы: corrupt, текст ошибки не содержит данных', async () => {
    const s = await seal(vault.key, ID, data)
    const cases: [string, typeof s][] = [
      [ID, { ...s, ciphertext: flip(s.ciphertext) }],
      [ID, { ...s, ciphertext: flip(s.ciphertext, 1024 + 15) }],
      [ID, { ...s, iv: flip(s.iv) }],
      [OTHER, s],
      [ID, { ...s, ciphertext: '' }],
      [ID, { ...s, ciphertext: '%%' }],
    ]
    for (const [id, bad] of cases) {
      const e = await unseal(vault.key, id, bad).then(() => null, (x: Error) => x)
      expect(e).toMatchObject({ code: 'corrupt' })
      expect(String(e)).not.toContain('CANARY')
    }
  })

  it('чужой ключ не читает запись', async () => {
    const s = await seal(vault.key, ID, data)
    await expect(unseal((await newVault(PASSWORD)).key, ID, s)).rejects.toMatchObject({ code: 'corrupt' })
  })
})
