import { defineConfig } from 'vitest/config'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { TEST_DATABASE_URL } from './tests/setup/db.ts'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      // Маркер server-only бросает вне react-server; в тестах серверный код импортируется напрямую.
      'server-only': path.resolve(import.meta.dirname, 'node_modules/server-only/empty.js'),
    },
  },
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['tests/setup/db.ts'],
          // Ключ одноразовый на каждый прогон: в репозитории ключей нет.
          env: { DATABASE_URL: TEST_DATABASE_URL, DOCS_KEK: randomBytes(32).toString('base64'), STORAGE_DRIVER: 'fs' },
          fileParallelism: false,
        },
      },
    ],
  },
})
