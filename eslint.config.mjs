import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**',
    '.next-on/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'design/**',
    'docs/**',
    'scripts/**',
    'licenses/**',
    '.claude/**',
    '.superpowers/**',
    '.playwright-mcp/**',
    'playwright-report/**',
    'test-results/**',
  ]),
])
