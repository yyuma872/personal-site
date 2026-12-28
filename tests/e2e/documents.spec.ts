import { readdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { expect, request as pwRequest, test } from '@playwright/test'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { E2E_BASE_URL, OWNER_SESSION } from './support/env'

// Раздел «Документы» (задача 6). Таблица documents одна на владельца: тесты идут по очереди и только в десктопном проекте.
test.use({ storageState: OWNER_SESSION })

// Сервер e2e пишет в fs-хранилище по умолчанию (STORAGE_FS_DIR не задан): .data/storage от корня репозитория.
const STORAGE = path.resolve('.data/storage/documents')
const pool = new Pool({ connectionString: TEST_DATABASE_URL })

const MARKER = 'E2E-SECRET-BODY-91c2'
const pdf = (text = MARKER) => Buffer.from(`%PDF-1.7\n${text}\n%%EOF\n`)
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])

const stored = async () => (await readdir(STORAGE).catch(() => [])).filter((n) => !n.endsWith('.tmp'))

test.describe('документы', () => {
  test.describe.configure({ mode: 'serial' })
  test.skip(({ isMobile }) => isMobile, 'одна таблица документов: только десктопный проект')

  test.beforeAll(async () => {
    await pool.query('delete from documents')
    await rm(STORAGE, { recursive: true, force: true })
  })
  test.afterAll(async () => {
    if (!pool.ended) await pool.end()
  })

  test('без входа API документов и файл дают 401', async () => {
    const anon = await pwRequest.newContext({ baseURL: E2E_BASE_URL, storageState: { cookies: [], origins: [] } })
    expect((await anon.get('/api/documents/6f1c1f0e-3b8a-4c62-9f0e-6a2b1b7c9d10')).status()).toBe(401)
    expect((await anon.get('/api/documents')).status()).toBe(401)
    await anon.dispose()
  })

  test('загрузка: этапы, зашифрованный файл в хранилище, название в списке', async ({ page }) => {
    await page.goto('/dashboard/documents')
    // Поле файла слушает страница после гидрации: раньше выбор файла теряется.
    await page.waitForLoadState('networkidle')
    await expect(page.locator('[data-doc-none]')).toContainText('Документов пока нет')
    await page.locator('[data-upload-category]').selectOption('contract')
    await page.locator('[data-upload-input]').setInputFiles({ name: 'Договор аренды офиса.pdf', mimeType: 'application/pdf', buffer: pdf() })
    await expect(page.locator('[data-upload-stage]')).toHaveText('Готово')
    const row = page.locator('[data-doc]', { hasText: 'Договор аренды офиса.pdf' })
    await expect(row).toBeVisible()
    await expect(row).toHaveAttribute('data-category', 'contract')

    const files = await stored()
    expect(files).toHaveLength(1)
    const bytes = await readFile(path.join(STORAGE, files[0]))
    for (const needle of [MARKER, '%PDF', 'Договор']) expect(bytes.includes(Buffer.from(needle))).toBe(false)
  })

  test('подмена расширения и файл больше 4 МБ отклоняются', async ({ page }) => {
    await page.goto('/dashboard/documents')
    // Поле файла слушает страница после гидрации: раньше выбор файла теряется.
    await page.waitForLoadState('networkidle')
    await page.locator('[data-upload-input]').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: PNG })
    await expect(page.locator('[data-upload-error]')).toContainText('Нужен PDF, PNG или JPG')

    const big = Buffer.concat([pdf(), Buffer.alloc(4 * 1024 * 1024)])
    const res = await page.request.post('/api/documents', {
      headers: { origin: E2E_BASE_URL },
      multipart: { category: 'other', file: { name: 'big.pdf', mimeType: 'application/pdf', buffer: big } },
    })
    expect(res.status()).toBe(413)
    expect(await stored()).toHaveLength(1)
  })

  test('поиск, фильтр, предпросмотр, скачивание, переименование', async ({ page }) => {
    // CSP кабинета (frame-src 'self') не мешает предпросмотру, а sandbox ответа остаётся единственным CSP документа.
    const violations: string[] = []
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP ${e.violatedDirective} ${e.blockedURI}`))
    })
    page.on('console', (m) => {
      if (m.text().startsWith('CSP ') || /Content Security Policy|Refused to/.test(m.text())) violations.push(m.text())
    })
    await page.goto('/dashboard/documents')
    await page.locator('[data-upload-category]').selectOption('certificate')
    await page.locator('[data-upload-input]').setInputFiles({ name: 'Сертификат React.png', mimeType: 'image/png', buffer: PNG })
    await expect(page.locator('[data-doc]')).toHaveCount(2)

    await page.locator('[data-doc-search]').fill('react')
    await expect(page.locator('[data-doc]')).toHaveCount(1)
    await page.locator('[data-doc-search]').fill('нет-такого')
    await expect(page.locator('[data-doc-none]')).toContainText('Ничего не нашлось')
    await page.getByRole('button', { name: 'Сбросить поиск' }).click()
    await page.locator('[data-doc-filter="contract"]').click()
    await expect(page.locator('[data-doc]')).toHaveCount(1)

    await page.locator('[data-doc]').first().click()
    const pv = page.locator('[data-doc-preview]')
    const id = await pv.getAttribute('data-doc-id')
    await expect(pv.locator('iframe[data-doc-frame]')).toHaveAttribute('src', `/api/documents/${id}`)
    const inline = await page.request.get(`/api/documents/${id}`)
    expect(inline.headers()['content-security-policy']).toBe('sandbox')
    expect(inline.headers()['content-disposition']).toMatch(/^inline; /)
    await expect(pv.locator('[data-doc-download]')).toHaveAttribute('href', `/api/documents/${id}?download=1`)
    const file = await page.request.get(`/api/documents/${id}?download=1`)
    expect(file.status()).toBe(200)
    expect(Buffer.from(await file.body()).equals(pdf())).toBe(true)
    expect(file.headers()['content-disposition']).toMatch(/^attachment; .*filename\*=UTF-8''/)

    await pv.locator('[data-doc-rename]').click()
    await pv.getByLabel('Новое название').fill('Договор аренды, 2026.pdf')
    await pv.locator('[data-rename-save]').click()
    await expect(pv.locator('[data-doc-title]')).toHaveText('Договор аренды, 2026.pdf')
    expect(violations).toEqual([])
    await page.reload()
    await expect(page.locator('[data-doc]', { hasText: 'Договор аренды, 2026.pdf' })).toBeVisible()
  })

  test('резюме на сайте: отметка открывает /files/resume-ru.pdf без входа, снятие даёт 404', async ({ page }) => {
    const anon = await pwRequest.newContext({ baseURL: E2E_BASE_URL, storageState: { cookies: [], origins: [] } })
    expect((await anon.get('/files/resume-ru.pdf')).status()).toBe(404)

    await page.goto('/dashboard/documents')
    await page.locator('[data-upload-category]').selectOption('resume')
    await page.locator('[data-upload-input]').setInputFiles({ name: 'Резюме.pdf', mimeType: 'application/pdf', buffer: pdf('RESUME') })
    await page.locator('[data-doc]', { hasText: 'Резюме.pdf' }).click()
    const sw = page.locator('[data-resume-visible]')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await expect(page.locator('[data-site-chip]')).toContainText('На сайте')

    const ru = await anon.get('/files/resume-ru.pdf')
    expect(ru.status()).toBe(200)
    expect(ru.headers()['content-type']).toBe('application/pdf')
    expect(Buffer.from(await ru.body()).equals(pdf('RESUME'))).toBe(true)
    expect((await anon.get('/files/resume-en.pdf')).status()).toBe(200) // старая ссылка уводит на русское

    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    expect((await anon.get('/files/resume-ru.pdf')).status()).toBe(404)
    await anon.dispose()
  })

  test('последние документы на панели и удаление с подтверждением', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page.locator('[data-widget="recentDocs"] [data-recent-docs] li')).toHaveCount(2)
    await expect(page.locator('[data-widget="recentDocs"]')).toContainText('Резюме.pdf')
    // Быстрая загрузка кладёт файл в «Прочее» и обновляет «Последние документы».
    await page.locator('[data-quick-upload] input[type="file"]').setInputFiles({ name: 'Быстрый.pdf', mimeType: 'application/pdf', buffer: pdf('QUICK') })
    await expect(page.locator('[data-quick-upload]')).toContainText('Сохранено в «Документах»')
    await expect(page.locator('[data-widget="recentDocs"] [data-recent-docs] li').first()).toContainText('Быстрый.pdf')

    await page.goto('/dashboard/documents')
    const before = (await stored()).length
    await page.locator('[data-doc]', { hasText: 'Резюме.pdf' }).click()
    await page.locator('[data-doc-delete]').click()
    await expect(page.locator('[data-delete-confirm]')).toBeVisible()
    await page.locator('[data-delete-yes]').click()
    await expect(page.locator('[data-toast]')).toContainText('Удалено: Резюме.pdf')
    await expect(page.locator('[data-doc]')).toHaveCount(3)
    expect(await stored()).toHaveLength(before - 1)
  })
})
