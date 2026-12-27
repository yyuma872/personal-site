import { randomBytes } from 'node:crypto'
import { defineConfig, devices } from '@playwright/test'
import { TEST_DATABASE_URL } from './tests/setup/db'
import { E2E_AUTH_SECRET, E2E_BASE_URL, E2E_MAIL_FILE, E2E_ON_PORT, E2E_ON_URL, E2E_PORT, E2E_TG_OWNER_ID, E2E_TG_TOKEN, E2E_TG_WEBHOOK_SECRET, E2E_USERS } from './tests/e2e/support/env'

const executablePath = process.env.PW_CHROMIUM_PATH

// Сервер e2e работает с тестовой БД (global-setup.ts её очищает) и тестовыми секретами.
// DOCS_KEK в CI приходит одноразовым из workflow, локально генерируется на прогон.
const serverEnv = {
  DATABASE_URL: TEST_DATABASE_URL,
  DOCS_KEK: process.env.DOCS_KEK ?? randomBytes(32).toString('base64'),
  STORAGE_DRIVER: 'fs',
  BETTER_AUTH_SECRET: E2E_AUTH_SECRET,
  BETTER_AUTH_URL: E2E_BASE_URL,
  OWNER_EMAIL: E2E_USERS.owner,
  TELEGRAM_BOT_TOKEN: E2E_TG_TOKEN,
  OWNER_TG_ID: String(E2E_TG_OWNER_ID),
  TELEGRAM_WEBHOOK_SECRET: E2E_TG_WEBHOOK_SECRET,
  // Тесты разводят лимиты по IP заголовком X-Forwarded-For: сервер считает себя за прокси на loopback.
  TRUSTED_PROXY: '127.0.0.1,::1',
  MAIL_CAPTURE_FILE: E2E_MAIL_FILE,
  // Пустое значение перекрывает переменную окружения машины: тесты не ходят в GitHub с чужим токеном.
  GITHUB_TOKEN: '',
  LEADS_STORE: 'off',
}

// Окно о cookie уже закрыто, как у вернувшегося посетителя; само окно проверяет cookie.spec.ts.
const seenCookie = {
  cookies: [],
  origins: [E2E_BASE_URL, E2E_ON_URL].map((origin) => ({ origin, localStorage: [{ name: 'cookie-ok', value: '1' }] })),
}

const worksAdmin = /portfolio-admin\.spec\.ts/
const settingsAdmin = /settings\.spec\.ts/
const sessions = /\/sessions\.spec\.ts$/
const kbFolders = /knowledge-folders\.spec\.ts/
const vault = /(^|\/)vault\.spec\.ts/
const dashboard = /\/dashboard\.spec\.ts$/
const music = /\/music\.spec\.ts$/
const tmaMusic = /\/tma-music\.spec\.ts$/
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: E2E_BASE_URL,
    trace: 'off',
    storageState: seenCookie,
    // Без UTF-8 в локали Chromium называет скачанный файл с кириллицей просто «download».
    launchOptions: { ...(executablePath ? { executablePath } : {}), env: { ...(process.env as Record<string, string>), LANG: 'C.UTF-8' } },
  },
  projects: [
    // Первый вход владельца через экран (настройка TOTP); остальные проекты берут его секрет.
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: desktop },
    { name: 'desktop-1440', use: desktop, dependencies: ['setup'], testIgnore: [worksAdmin, settingsAdmin, sessions, kbFolders, vault, dashboard, music, tmaMusic] },
    {
      name: 'mobile-390',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
      dependencies: ['setup'],
      testIgnore: [worksAdmin, settingsAdmin, sessions, kbFolders, vault, dashboard, music, tmaMusic],
    },
    // Сейф в базе один на всех: одна спека, одним проектом (телефон проверяется внутри неё).
    { name: 'vault', testMatch: vault, use: desktop, dependencies: ['setup'] },
    // Меняет общую расстановку блоков, которую читают documents и knowledge-search: после них.
    { name: 'dashboard', testMatch: dashboard, use: desktop, dependencies: ['desktop-1440', 'mobile-390'] },
    // Библиотека музыки и блок на главной общие; создаёт страницу базы знаний: после спеков главной и сейфа.
    { name: 'music', testMatch: music, use: desktop, dependencies: ['dashboard', 'vault'] },
    // Та же библиотека, но из Mini App: после спека кабинета.
    { name: 'tma-music', testMatch: tmaMusic, use: desktop, dependencies: ['music'] },
    // Меняет общий режим сортировки базы знаний (от него зависят «Выше» и «Ниже»): после остальных спеков базы.
    { name: 'kb-folders', testMatch: kbFolders, use: desktop, dependencies: ['desktop-1440', 'mobile-390'] },
    // Меняет общую таблицу works, которую читают тесты портфолио и главной: идёт после них, а не рядом.
    { name: 'works-admin', testMatch: worksAdmin, use: desktop, dependencies: ['desktop-1440', 'mobile-390'] },
    // Меняет ссылку заказа и favicon на всех публичных страницах и почту владельца: одним из последних.
    { name: 'settings-admin', testMatch: settingsAdmin, use: desktop, dependencies: ['works-admin'] },
    // Выходит на всех устройствах, а сессия у тестов одна: когда не идёт уже ни один другой проект.
    { name: 'sessions', testMatch: sessions, use: desktop, dependencies: ['settings-admin', 'tma-music', 'kb-folders'] },
  ],
  // Серверы поднимаются по очереди: сначала основной (он же готовит базу), потом копия с хранением заявок.
  // LEADS_STORE попадает в статические страницы при сборке, поэтому у копии своя сборка в .next-on.
  webServer: [
    {
      command: `npm run e2e:prepare && npm run build && npm start -- --port ${E2E_PORT}`,
      url: E2E_BASE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: serverEnv,
    },
    {
      command: `npm run build && npm start -- --port ${E2E_ON_PORT}`,
      url: `${E2E_ON_URL}/ru`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: { ...serverEnv, LEADS_STORE: 'on', NEXT_DIST_DIR: '.next-on', BETTER_AUTH_URL: E2E_ON_URL },
    },
  ],
})
