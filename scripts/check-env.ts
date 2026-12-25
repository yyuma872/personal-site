// npm run env:check: те же требования к переменным, что при старте сервера (src/env.ts). Значения не печатает.
// Запуск: node (type stripping); условие react-server нужно пакету server-only.
import nextEnv from '@next/env'
import { parseEnv } from '../src/env.ts'

nextEnv.loadEnvConfig(process.cwd())
try {
  parseEnv(process.env)
  console.log('Переменные окружения в порядке.')
} catch (e) {
  console.error((e as Error).message)
  process.exit(1)
}
