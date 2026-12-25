// Сборка на Vercel. Миграции и заглушки портфолио — только при выкладке в production.
// Пробные сборки веток (preview) часто смотрят в ту же базу: незаконченная ветка не должна менять её структуру.
import { execSync } from 'node:child_process'

const run = (cmd) => execSync(cmd, { stdio: 'inherit' })

if (process.env.VERCEL_ENV === 'production') {
  // С неверной переменной сервер не стартует и сайт отвечает 500. Лучше упасть здесь: прежняя выкладка продолжит работать.
  run('npm run env:check')
  run('npm run db:migrate')
  run('npm run seed:works')
} else {
  console.log(`VERCEL_ENV=${process.env.VERCEL_ENV ?? ''}: миграции и заглушки пропущены, база не меняется.`)
}
run('npx next build')
