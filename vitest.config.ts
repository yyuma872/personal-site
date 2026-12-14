import { defineConfig } from 'vitest/config'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import os from 'node:os'
import { TEST_DATABASE_URL } from './tests/setup/db.ts'

// Переменные входа одинаковы для всех проектов. Секрет одноразовый на каждый прогон.
const authEnv = {
  BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  BETTER_AUTH_URL: 'http://localhost:3000',
  OWNER_EMAIL: 'owner@test.local',
}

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
      {
        // next-intl импортирует 'next/server' без расширения: пусть его разрешает vite, а не node.
        test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], env: authEnv, server: { deps: { inline: ['next-intl'] } } },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['tests/setup/db.ts'],
          // Ключ одноразовый на каждый прогон: в репозитории ключей нет.
          env: { ...authEnv, DATABASE_URL: TEST_DATABASE_URL, DOCS_KEK: randomBytes(32).toString('base64'), STORAGE_DRIVER: 'fs', STORAGE_FS_DIR: path.join(os.tmpdir(), `ps-docs-${randomBytes(4).toString('hex')}`) },
          fileParallelism: false,
        },
      },
    ],
  },
})
