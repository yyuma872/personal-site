import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Pool } from 'pg'

// Репетиция восстановления (docs/project/backup.md): дамп → шифрование age → расшифровка → восстановление в новую БД → count(*) совпал.
// Нужны pg_dump, pg_restore, age, а роли БД нужно право CREATEDB (scripts/db-local.sh его выдаёт; в CI роль суперпользователь).

const have = (bin: string) => spawnSync('which', [bin]).status === 0
const tools = ['pg_dump', 'pg_restore', 'age', 'age-keygen'].every(have)

const SOURCE = process.env.DATABASE_URL!
const withDb = (url: string, name: string) => {
  const u = new URL(url)
  u.pathname = `/${name}`
  return u.toString()
}

const run = (script: string, env: Record<string, string | undefined>, args: string[] = []) =>
  spawnSync('bash', [path.resolve('scripts', script), ...args], { env: { PATH: process.env.PATH, ...env } as unknown as NodeJS.ProcessEnv, encoding: 'utf8' })

describe.skipIf(!tools)('бэкап и восстановление БД', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ps-backup-'))
  const identity = path.join(dir, 'identity.txt')
  const otherIdentity = path.join(dir, 'other.txt')
  let recipient = ''
  const admin = new Pool({ connectionString: SOURCE })
  const tmpDb = `restore_check_${randomBytes(4).toString('hex')}`
  let backupFile = ''

  beforeAll(async () => {
    // Дамп больше 64 КиБ (блок age): нужен для проверки повреждённой середины. Случайные данные не сжимаются.
    await admin.query(`create table if not exists backup_filler (b text)`)
    await admin.query(`insert into backup_filler select encode(gen_random_bytes(1024), 'hex') from generate_series(1, 200)`).catch(async () => {
      await admin.query(`insert into backup_filler select md5(random()::text) || md5(random()::text) || md5(random()::text) || md5(random()::text) from generate_series(1, 4000)`)
    })
    // Ключи одноразовые на тест, в репозитории ключей нет.
    execFileSync('age-keygen', ['-o', identity], { stdio: 'ignore' })
    execFileSync('age-keygen', ['-o', otherIdentity], { stdio: 'ignore' })
    recipient = execFileSync('age-keygen', ['-y', identity], { encoding: 'utf8' }).trim()
  })
  afterAll(async () => {
    await admin.query(`drop table if exists backup_filler`)
    await admin.query(`drop database if exists ${tmpDb} with (force)`)
    await admin.end()
    rmSync(dir, { recursive: true, force: true })
  })

  it('backup.sh пишет backup-YYYYMMDD-HHMM.dump.enc, внутри нет открытого дампа', () => {
    const out = path.join(dir, 'out')
    const r = run('backup.sh', { DATABASE_URL: SOURCE, BACKUP_AGE_RECIPIENT: recipient, BACKUP_DIR: out })
    expect(r.status, r.stderr).toBe(0)
    const files = readdirSync(out)
    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/^backup-\d{8}-\d{4}\.dump\.enc$/)
    backupFile = path.join(out, files[0])
    expect(r.stdout).toContain(backupFile)
    const bytes = readFileSync(backupFile)
    expect(bytes.subarray(0, 19).toString()).toBe('age-encryption.org/')
    expect(bytes.includes(Buffer.from('PGDMP'))).toBe(false)
    // Строка подключения (с паролем) не попадает ни в вывод, ни в имя файла.
    expect(r.stdout + r.stderr).not.toContain(new URL(SOURCE).password)
  })

  it('строка подключения не передаётся pg_dump аргументом (не видна в ps)', () => {
    const bin = path.join(dir, 'bin')
    mkdirSync(bin, { recursive: true })
    const real = execFileSync('bash', ['-c', 'command -v pg_dump'], { encoding: 'utf8' }).trim()
    const argsFile = path.join(dir, 'pg_dump.args')
    writeFileSync(path.join(bin, 'pg_dump'), `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > ${JSON.stringify(argsFile)}\nexec ${JSON.stringify(real)} "$@"\n`)
    chmodSync(path.join(bin, 'pg_dump'), 0o755)
    const r = spawnSync('bash', [path.resolve('scripts', 'backup.sh')], {
      env: { PATH: `${bin}:${process.env.PATH}`, DATABASE_URL: SOURCE, BACKUP_AGE_RECIPIENT: recipient, BACKUP_DIR: path.join(dir, 'argv') } as unknown as NodeJS.ProcessEnv,
      encoding: 'utf8',
    })
    expect(r.status, r.stderr).toBe(0)
    const args = readFileSync(argsFile, 'utf8')
    expect(args).not.toContain(new URL(SOURCE).password)
    expect(args).not.toContain('postgres://')
  })

  it('нечисловой BACKUP_KEEP_DAYS отклоняется до бэкапа', () => {
    const out = path.join(dir, 'keep')
    const r = run('backup.sh', { DATABASE_URL: SOURCE, BACKUP_AGE_RECIPIENT: recipient, BACKUP_DIR: out, BACKUP_KEEP_DAYS: '7d' })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('BACKUP_KEEP_DAYS')
    expect(existsSync(out) ? readdirSync(out) : []).toEqual([])
  })

  it('без ключа шифрования бэкап не создаётся (открытого дампа на диске нет)', () => {
    const out = path.join(dir, 'nokey')
    const r = run('backup.sh', { DATABASE_URL: SOURCE, BACKUP_DIR: out })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('BACKUP_AGE_RECIPIENT')
    expect(existsSync(out) ? readdirSync(out) : []).toEqual([])
  })

  it('restore.sh в новую БД: count(*) всех таблиц совпадает с исходной', async () => {
    await admin.query(`create database ${tmpDb}`)
    const target = withDb(SOURCE, tmpDb)
    const r = run('restore.sh', { BACKUP_AGE_IDENTITY: identity }, [backupFile, target])
    expect(r.status, r.stderr).toBe(0)

    const copy = new Pool({ connectionString: target })
    try {
      const tables = (await admin.query<{ t: string }>(`select table_schema || '.' || table_name as t from information_schema.tables where table_schema in ('public', 'drizzle') and table_type = 'BASE TABLE' order by 1`)).rows.map((x) => x.t)
      expect(tables.length).toBeGreaterThan(10)
      const copied = (await copy.query<{ t: string }>(`select table_schema || '.' || table_name as t from information_schema.tables where table_schema in ('public', 'drizzle') and table_type = 'BASE TABLE' order by 1`)).rows.map((x) => x.t)
      expect(copied).toEqual(tables)
      const counts = async (pool: Pool) => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, (await pool.query(`select count(*)::int as n from ${t.replace('.', '"."').replace(/^/, '"').replace(/$/, '"')}`)).rows[0].n])))
      expect(await counts(copy)).toEqual(await counts(admin))
    } finally {
      await copy.end()
    }
  })

  it('restore.sh отказывается писать в непустую БД', () => {
    const r = run('restore.sh', { BACKUP_AGE_IDENTITY: identity }, [backupFile, SOURCE])
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/не пуст/)
  })

  it('повреждённая середина файла: restore.sh падает и не оставляет в БД ни одной таблицы', async () => {
    const bytes = readFileSync(backupFile)
    expect(bytes.length).toBeGreaterThan(3 * 64 * 1024)
    const broken = Buffer.from(bytes)
    broken[Math.floor(bytes.length * 0.6)] ^= 0xff
    const brokenFile = path.join(dir, 'broken.dump.enc')
    writeFileSync(brokenFile, broken)
    const name = `${tmpDb}_b`
    await admin.query(`create database ${name}`)
    try {
      const r = run('restore.sh', { BACKUP_AGE_IDENTITY: identity }, [brokenFile, withDb(SOURCE, name)])
      expect(r.status).not.toBe(0)
      const c = new Pool({ connectionString: withDb(SOURCE, name) })
      try {
        expect((await c.query(`select count(*)::int as n from information_schema.tables where table_schema in ('public', 'drizzle')`)).rows[0].n).toBe(0)
      } finally {
        await c.end()
      }
    } finally {
      await admin.query(`drop database if exists ${name} with (force)`)
    }
  })

  it('чужой ключ не расшифровывает бэкап', async () => {
    const name = `${tmpDb}_x`
    await admin.query(`create database ${name}`)
    try {
      const r = run('restore.sh', { BACKUP_AGE_IDENTITY: otherIdentity }, [backupFile, withDb(SOURCE, name)])
      expect(r.status).not.toBe(0)
      const c = new Pool({ connectionString: withDb(SOURCE, name) })
      expect((await c.query(`select count(*)::int as n from information_schema.tables where table_schema = 'public'`)).rows[0].n).toBe(0)
      await c.end()
    } finally {
      await admin.query(`drop database if exists ${name} with (force)`)
    }
  })
})
