// npm run owner:create [-- email]
// Создаёт единственного пользователя кабинета и сразу настраивает второй фактор (TOTP): QR и otpauth-URI в терминале,
// проверка кода, резервные коды. Вход одним паролем невозможен с первого дня (M1 аудита 2b).
// Пароль вводится без эха и дважды: он не попадает ни в аргументы, ни в историю оболочки, ни в файлы.
// Владелец, созданный старой версией скрипта (без TOTP): повторный запуск спросит пароль и настроит TOTP.
// Запуск: node (type stripping, Node ≥ 22.18), поэтому импорты из src с расширением .ts.
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import nextEnv from '@next/env'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createAuth } from '../src/server/create-auth.ts'
import { isAPIError } from 'better-auth/api'
import { beginOwnerTotp, checkNewPassword, createOwner, ownerEmailForScript } from '../src/server/owner.ts'
import { totpQrTerminal, totpSecret } from '../src/server/totp-qr.ts'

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

function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  return new Promise((resolve) => rl.question(question, (answer) => (rl.close(), resolve(answer.trim()))))
}

const { DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL } = process.env
if (!DATABASE_URL || !BETTER_AUTH_SECRET) fail('Нужны DATABASE_URL и BETTER_AUTH_SECRET (docs/project/env.md)')

const pool = new Pool({ connectionString: DATABASE_URL })
// После смены почты в кабинете владелец — owner_email из базы, а не OWNER_EMAIL.
const stored = (await pool.query(`select value from site_settings where key = 'owner_email'`)).rows[0]?.value
const { email, conflict } = ownerEmailForScript(process.argv[2], typeof stored === 'string' ? stored : undefined, process.env.OWNER_EMAIL)
if (conflict) fail(`Почта владельца сменена в кабинете. Запустите: npm run owner:create -- ${conflict}`)
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Укажите почту: npm run owner:create -- name@example.com или OWNER_EMAIL')
if (!stored && process.env.OWNER_EMAIL && process.env.OWNER_EMAIL.trim().toLowerCase() !== email) {
  console.warn(`Внимание: OWNER_EMAIL другой, кабинет откроется только для ${process.env.OWNER_EMAIL}.`)
}
if (!process.stdin.isTTY) fail('Запустите в терминале: пароль вводится вручную, без эха.')

try {
  const auth = createAuth(drizzle({ client: pool }), {
    secret: BETTER_AUTH_SECRET,
    baseURL: BETTER_AUTH_URL ?? 'http://localhost:3000',
    // Скрипт не принимает HTTP-запросов: источник IP ему не нужен.
    trustedProxy: '',
  })
  // Проверка до вопроса о пароле: при готовом владельце скрипт ничего не спрашивает и не меняет.
  const found = await (await auth.$context).internalAdapter.findUserByEmail(email, { includeAccounts: true })
  const hasPassword = found?.accounts.some((a) => a.providerId === 'credential')
  if (hasPassword && (found!.user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled) {
    console.log(`Владелец ${email} уже есть, второй фактор настроен. Ничего не изменено.`)
  } else if (hasPassword) {
    console.log(`Владелец ${email} уже есть, но второй фактор не настроен. Настроим его сейчас.`)
    await setupTotp(auth, await askHidden(`Пароль ${email}: `))
  } else {
    await create(auth)
  }
} finally {
  await pool.end()
}

async function create(auth: ReturnType<typeof createAuth>) {
  const password = await askHidden(`Пароль для ${email} (не меньше 12 символов): `)
  const repeat = await askHidden('Повторите пароль: ')
  const problem = checkNewPassword(password, repeat)
  if (problem) fail(problem)
  await createOwner(auth, { email, password })
  console.log(`Владелец ${email} создан. Теперь второй фактор.`)
  await setupTotp(auth, password)
}

async function setupTotp(auth: ReturnType<typeof createAuth>, password: string) {
  let setup
  try {
    setup = await beginOwnerTotp(auth, { email, password })
  } catch (e) {
    if (isAPIError(e) && e.statusCode === 401) fail('Неверный пароль.')
    throw e
  }
  console.log('\nОтсканируйте QR приложением-аутентификатором (Google Authenticator, 1Password, Aegis и т. п.):\n')
  console.log(await totpQrTerminal(setup.totpURI))
  console.log(`Или введите ключ вручную: ${totpSecret(setup.totpURI)}`)
  console.log(`otpauth-URI: ${setup.totpURI}\n`)
  for (let attempt = 1; attempt <= 5; attempt++) {
    if (await setup.confirm(await ask('Код из приложения (6 цифр): '))) {
      console.log('\nВторой фактор включён. Резервные коды (каждый одноразовый), сохраните их вне этого компьютера:\n')
      console.log(setup.backupCodes.join('\n'))
      console.log('\nВход: /dashboard/login, пароль и код из приложения. Очистите экран терминала (clear).')
      return
    }
    console.log('Код не подошёл, попробуйте ещё раз.')
  }
  fail('Второй фактор не включён. Запустите npm run owner:create ещё раз, чтобы закончить настройку.')
}
