import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { parseEnv } from '@/env'

const KEK = randomBytes(32).toString('base64')
const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  DOCS_KEK: KEK,
  STORAGE_DRIVER: 'fs',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  BETTER_AUTH_URL: 'http://localhost:3000',
  OWNER_EMAIL: 'owner@example.com',
}
const s3 = {
  S3_ENDPOINT: 'https://acc.r2.cloudflarestorage.com',
  S3_BUCKET: 'docs',
  S3_ACCESS_KEY_ID: 'id',
  S3_SECRET_ACCESS_KEY: 'secret',
}

describe('parseEnv', () => {
  it('без DATABASE_URL падает с понятной ошибкой, где названа переменная', () => {
    expect(() => parseEnv({ ...base, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/)
  })

  it('отклоняет DATABASE_URL не в формате postgres URL', () => {
    expect(() => parseEnv({ ...base, DATABASE_URL: 'localhost:5432/db' })).toThrow(/DATABASE_URL/)
  })

  it('не печатает значение переменной в ошибке', () => {
    expect(() => parseEnv({ ...base, DATABASE_URL: 'mysql://u:secret-pass@h/db' })).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining('secret-pass') }),
    )
  })

  it('принимает корректный postgres URL', () => {
    expect(parseEnv(base).DATABASE_URL).toBe(base.DATABASE_URL)
  })
})

describe('parseEnv: DOCS_KEK', () => {
  it('отдаёт KEK как Buffer из 32 байт', () => {
    const kek = parseEnv(base).DOCS_KEK
    expect(Buffer.isBuffer(kek)).toBe(true)
    expect(kek.equals(Buffer.from(KEK, 'base64'))).toBe(true)
  })

  it('без DOCS_KEK падает', () => {
    expect(() => parseEnv({ ...base, DOCS_KEK: undefined })).toThrow(/DOCS_KEK/)
  })

  it.each([
    ['31 байт', randomBytes(31).toString('base64')],
    ['33 байта', randomBytes(33).toString('base64')],
    ['16 байт', randomBytes(16).toString('base64')],
    ['пустая строка', ''],
    ['не base64', '!'.repeat(44)],
    ['base64 с мусором внутри', KEK.slice(0, 20) + '*' + KEK.slice(21)],
    ['hex вместо base64', randomBytes(32).toString('hex')],
  ])('отклоняет KEK: %s', (_, value) => {
    expect(() => parseEnv({ ...base, DOCS_KEK: value })).toThrow(/DOCS_KEK/)
  })

  it('не печатает KEK в ошибке', () => {
    const bad = randomBytes(31).toString('base64')
    expect(() => parseEnv({ ...base, DOCS_KEK: bad })).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining(bad) }),
    )
  })
})

describe('parseEnv: хранилище', () => {
  it('для fs по умолчанию берёт каталог .data/storage', () => {
    const env = parseEnv(base)
    expect(env.STORAGE_DRIVER === 'fs' && env.STORAGE_FS_DIR).toBe('.data/storage')
  })

  it('для fs берёт STORAGE_FS_DIR, если задан', () => {
    const env = parseEnv({ ...base, STORAGE_FS_DIR: '/srv/docs' })
    expect(env.STORAGE_DRIVER === 'fs' && env.STORAGE_FS_DIR).toBe('/srv/docs')
  })

  it('без STORAGE_DRIVER падает', () => {
    expect(() => parseEnv({ ...base, STORAGE_DRIVER: undefined })).toThrow(/STORAGE_DRIVER/)
  })

  it('отклоняет неизвестный STORAGE_DRIVER', () => {
    expect(() => parseEnv({ ...base, STORAGE_DRIVER: 'blob' })).toThrow(/STORAGE_DRIVER/)
  })

  it('для fs не требует S3_*', () => {
    expect(() => parseEnv(base)).not.toThrow()
  })

  it('для s3 требует все S3_* и называет недостающую', () => {
    expect(() => parseEnv({ ...base, STORAGE_DRIVER: 's3', ...s3, S3_BUCKET: undefined })).toThrow(/S3_BUCKET/)
  })

  it('для s3 по умолчанию region = auto', () => {
    const env = parseEnv({ ...base, STORAGE_DRIVER: 's3', ...s3 })
    expect(env.STORAGE_DRIVER === 's3' && env.S3_REGION).toBe('auto')
  })

  it('для s3 отклоняет S3_ENDPOINT не URL', () => {
    expect(() => parseEnv({ ...base, STORAGE_DRIVER: 's3', ...s3, S3_ENDPOINT: 'not a url' })).toThrow(/S3_ENDPOINT/)
  })
})

describe('parseEnv: вход владельца', () => {
  it.each(['BETTER_AUTH_SECRET', 'BETTER_AUTH_URL', 'OWNER_EMAIL'])('без %s падает и называет переменную', (name) => {
    expect(() => parseEnv({ ...base, [name]: undefined })).toThrow(new RegExp(name))
  })

  it('отклоняет BETTER_AUTH_SECRET короче 32 символов и не печатает его', () => {
    const short = 'short-secret-value'
    expect(() => parseEnv({ ...base, BETTER_AUTH_SECRET: short })).toThrow(/BETTER_AUTH_SECRET/)
    expect(() => parseEnv({ ...base, BETTER_AUTH_SECRET: short })).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining(short) }),
    )
  })

  it('отклоняет BETTER_AUTH_URL не http(s)', () => {
    expect(() => parseEnv({ ...base, BETTER_AUTH_URL: 'localhost:3000' })).toThrow(/BETTER_AUTH_URL/)
  })

  it('отклоняет OWNER_EMAIL не почту', () => {
    expect(() => parseEnv({ ...base, OWNER_EMAIL: 'owner' })).toThrow(/OWNER_EMAIL/)
  })

  it('приводит OWNER_EMAIL к нижнему регистру: Better Auth хранит почту так же', () => {
    expect(parseEnv({ ...base, OWNER_EMAIL: ' Owner@Example.COM ' }).OWNER_EMAIL).toBe('owner@example.com')
  })
})

describe('переменные бота', () => {
  it('необязательны, пустая строка = не задано', () => {
    const e = parseEnv({ ...base, TELEGRAM_BOT_TOKEN: '', OWNER_TG_ID: '' })
    expect(e.TELEGRAM_BOT_TOKEN).toBeUndefined()
    expect(e.OWNER_TG_ID).toBeUndefined()
  })
  it('принимает корректные значения и приводит OWNER_TG_ID к числу', () => {
    const e = parseEnv({ ...base, TELEGRAM_BOT_TOKEN: '123456:ABCdef_ghijklmnopqrstu', TELEGRAM_WEBHOOK_SECRET: 'a-b_C1', OWNER_TG_ID: '4200', CRON_SECRET: 'x'.repeat(16) })
    expect(e.OWNER_TG_ID).toBe(4200)
  })
  it('отклоняет плохие значения и не печатает токен', () => {
    expect(() => parseEnv({ ...base, TELEGRAM_BOT_TOKEN: 'not-a-token-secret' })).toThrow(/TELEGRAM_BOT_TOKEN/)
    expect(() => parseEnv({ ...base, TELEGRAM_BOT_TOKEN: 'not-a-token-secret' })).toThrow(expect.not.objectContaining({ message: expect.stringContaining('not-a-token-secret') }))
    expect(() => parseEnv({ ...base, TELEGRAM_WEBHOOK_SECRET: 'bad secret!' })).toThrow(/TELEGRAM_WEBHOOK_SECRET/)
    expect(() => parseEnv({ ...base, OWNER_TG_ID: 'abc' })).toThrow(/OWNER_TG_ID/)
    expect(() => parseEnv({ ...base, CRON_SECRET: 'short' })).toThrow(/CRON_SECRET/)
  })
})

describe('почта (необязательна)', () => {
  it('без SMTP_URL и MAIL_FROM окружение верно', () => {
    expect(parseEnv({ ...base, SMTP_URL: '', MAIL_FROM: '' }).SMTP_URL).toBeUndefined()
  })
  it('принимает smtp и smtps, отклоняет другое и не печатает значение', () => {
    expect(parseEnv({ ...base, SMTP_URL: 'smtps://u:p@host:465', MAIL_FROM: 'Сайт <a@b.co>' }).MAIL_FROM).toBe('Сайт <a@b.co>')
    expect(() => parseEnv({ ...base, SMTP_URL: 'https://u:topsecret@host' })).toThrow(/SMTP_URL/)
    expect(() => parseEnv({ ...base, SMTP_URL: 'https://u:topsecret@host' })).not.toThrow(/topsecret/)
  })
})

describe('npm run env:check', () => {
  const run = (extra: Record<string, string>) => {
    const env = { PATH: process.env.PATH, NODE_ENV: 'production', ...base, ...extra } as unknown as NodeJS.ProcessEnv
    return spawnSync(process.execPath, ['--conditions=react-server', 'scripts/check-env.ts'], { env, encoding: 'utf8' })
  }
  it('верное окружение: код 0; неверная переменная: код 1, имя и требование без значения', () => {
    expect(run({}).status).toBe(0)
    const bad = run({ OWNER_TG_ID: '@secret_name' })
    expect(bad.status).toBe(1)
    expect(bad.stderr).toMatch(/OWNER_TG_ID: нужен числовой id/)
    expect(bad.stderr + bad.stdout).not.toContain('secret_name')
  })
})

describe('пробелы от вставки', () => {
  it('у необязательных переменных убираются', () => {
    const env = parseEnv({ ...base, OWNER_TG_ID: ' 42\n', CRON_SECRET: 'x'.repeat(20) + '\n', TELEGRAM_BOT_TOKEN: ' 123456:ABCdef_ghi ' })
    expect(env).toMatchObject({ OWNER_TG_ID: 42, CRON_SECRET: 'x'.repeat(20), TELEGRAM_BOT_TOKEN: '123456:ABCdef_ghi' })
  })
})

describe('GITHUB_TOKEN', () => {
  it('необязателен, пустая строка = не задан', () => {
    expect(parseEnv(base).GITHUB_TOKEN).toBeUndefined()
    expect(parseEnv({ ...base, GITHUB_TOKEN: '' }).GITHUB_TOKEN).toBeUndefined()
    expect(parseEnv({ ...base, GITHUB_TOKEN: 'github_pat_11ABC_def' }).GITHUB_TOKEN).toBe('github_pat_11ABC_def')
    // Переменная с этим именем часто уже есть в окружении (CI, облачные среды): формат значения не навязываем.
    expect(parseEnv({ ...base, GITHUB_TOKEN: 'ghs_a.b-c' }).GITHUB_TOKEN).toBe('ghs_a.b-c')
  })

  it('с пробелом или переводом строки отклоняется, значение не печатается', () => {
    for (const bad of ['ghp_abc def', 'ghp_abc\r\nX-Evil: 1']) {
      expect(() => parseEnv({ ...base, GITHUB_TOKEN: bad })).toThrow(/GITHUB_TOKEN/)
      expect(() => parseEnv({ ...base, GITHUB_TOKEN: bad })).not.toThrow(/ghp_abc/)
    }
  })
})
