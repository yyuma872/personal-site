// npm run owner:create [-- email]
// Создаёт единственного пользователя кабинета. Пароль вводится в терминале без эха и дважды:
// он не попадает ни в аргументы, ни в историю оболочки, ни в файлы. TOTP настраивается при первом входе.
// Запуск: node (type stripping, Node ≥ 22.18), поэтому импорты из src с расширением .ts.
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import nextEnv from '@next/env'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createAuth } from '../src/server/create-auth.ts'
import { checkNewPassword, createOwner } from '../src/server/owner.ts'

// Те же .env-файлы и порядок, что у Next.js (как в drizzle.config.ts). @next/env — CommonJS.
nextEnv.loadEnvConfig(process.cwd())

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

function askHidden(question: string): Promise<string> {
  let muted = false
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk, encoding)
      done()
    },
  })
  const rl = createInterface({ input: process.stdin, output, terminal: true })
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
    muted = true
  })
}

const email = (process.argv[2] ?? process.env.OWNER_EMAIL ?? '').trim().toLowerCase()
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Укажите почту: npm run owner:create -- name@example.com или OWNER_EMAIL')
if (process.env.OWNER_EMAIL && process.env.OWNER_EMAIL.trim().toLowerCase() !== email) {
  console.warn(`Внимание: OWNER_EMAIL другой, кабинет откроется только для ${process.env.OWNER_EMAIL}.`)
}
const { DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL } = process.env
if (!DATABASE_URL || !BETTER_AUTH_SECRET) fail('Нужны DATABASE_URL и BETTER_AUTH_SECRET (docs/project/env.md)')
if (!process.stdin.isTTY) fail('Запустите в терминале: пароль вводится вручную, без эха.')

const pool = new Pool({ connectionString: DATABASE_URL })
try {
  const auth = createAuth(drizzle({ client: pool }), {
    secret: BETTER_AUTH_SECRET,
    baseURL: BETTER_AUTH_URL ?? 'http://localhost:3000',
    // Скрипт не принимает HTTP-запросов: источник IP ему не нужен.
    trustedProxy: '',
  })
  // Проверка до вопроса о пароле: повторный запуск ничего не спрашивает и не меняет.
  const found = await (await auth.$context).internalAdapter.findUserByEmail(email, { includeAccounts: true })
  if (found?.accounts.some((a) => a.providerId === 'credential')) console.log(`Владелец ${email} уже есть, ничего не изменено.`)
  else await ask(auth)
} finally {
  await pool.end()
}

async function ask(auth: ReturnType<typeof createAuth>) {
  const password = await askHidden(`Пароль для ${email} (не меньше 12 символов): `)
  const repeat = await askHidden('Повторите пароль: ')
  const problem = checkNewPassword(password, repeat)
  if (problem) fail(problem)
  const result = await createOwner(auth, { email, password })
  console.log(
    result === 'created'
      ? `Владелец ${email} создан. Откройте /dashboard/login: при первом входе настроите код из приложения.`
      : `Владелец ${email} уже есть, ничего не изменено.`,
  )
}
