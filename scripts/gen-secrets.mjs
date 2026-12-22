#!/usr/bin/env node
// Генерирует секреты для стенда НА ВАШЕЙ МАШИНЕ и печатает их в терминал.
// Ничего не сохраняет и никуда не отправляет. Значения не присылайте в чат.
// Запуск: npm run secrets:generate
import { randomBytes } from 'node:crypto'

const rows = [
  ['DOCS_KEK', randomBytes(32).toString('base64'), 'главный ключ документов — сохраните копию в менеджере паролей и на бумаге'],
  ['BETTER_AUTH_SECRET', randomBytes(32).toString('base64'), 'подпись сессий входа'],
  ['TELEGRAM_WEBHOOK_SECRET', randomBytes(24).toString('hex'), 'секрет webhook бота'],
  ['CRON_SECRET', randomBytes(24).toString('hex'), 'секрет ежедневной задачи'],
]

console.log('\nНовые секреты (каждый запуск даёт новые значения):\n')
for (const [name, value, note] of rows) {
  console.log(`${name}\n  ${value}\n  — ${note}\n`)
}
console.log('Вставьте их в Vercel → Settings → Environment Variables, отметив Sensitive.')
console.log('Не отправляйте эти значения в чат, почту или мессенджеры.\n')
