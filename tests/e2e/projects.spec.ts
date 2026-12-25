import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { Pool } from 'pg'
import { TEST_DATABASE_URL } from '../setup/db'
import { OWNER_SESSION } from './support/env'

// Проекты в кабинете. Десктоп и телефон идут параллельно: названия уникальны, записи убираются за собой.
// В GitHub ничего не уходит: GITHUB_TOKEN пуст, коммиты кладёт сам тест, а свежая syncedAt отменяет автообновление.
test.use({ storageState: OWNER_SESSION })

const pool = new Pool({ connectionString: TEST_DATABASE_URL })
const made: string[] = []
const pages: string[] = []

test.afterAll(async () => {
  if (made.length) await pool.query('delete from projects where name = any($1)', [made])
  if (pages.length) await pool.query('delete from pages where id = any($1)', [pages])
  await pool.end()
})

const unique = (base: string) => {
  const name = `${base} ${test.info().project.name} ${Date.now() % 100_000}`
  made.push(name)
  return name
}

async function seed(name: string, opts: { repo?: string; error?: string; commits?: number } = {}) {
  const { rows } = await pool.query<{ id: string }>('insert into projects(name, status, repo) values ($1, $2, $3) returning id', [name, 'active', opts.repo ?? null])
  const id = rows[0].id
  if (opts.repo) await pool.query('insert into project_sync(project_id, synced_at, error, default_branch) values ($1, now(), $2, $3)', [id, opts.error ?? null, 'main'])
  const messages = ['feat: запись на приём', 'fix: время в письме', 'docs: как выложить']
  for (let i = 0; i < (opts.commits ?? 0); i++) {
    await pool.query(
      `insert into project_commits(project_id, sha, author, message, committed_at, url) values ($1, $2, 'e2e', $3, now() - make_interval(days => $4), $5)`,
      [id, `${i}`.padStart(40, 'a'), messages[i % 3], i, `https://github.com/e2e/demo/commit/${i}`],
    )
  }
  return id
}

const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
const titles = (page: Page) => page.locator('[data-stage]').evaluateAll((els) => els.map((e) => e.getAttribute('data-stage')))

test('создать проект, завести этапы, отметить и переставить с клавиатуры, удалить с подтверждением', async ({ page }) => {
  const name = unique('Сайт клиники')
  await page.goto('/dashboard/projects')
  await expect(page.getByRole('navigation', { name: 'Разделы' }).getByRole('link', { name: 'Проекты' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: 'Новый проект' }).first().click()
  const form = page.locator('[data-project-form]')
  await form.getByLabel('Название').fill(name)
  await form.getByText('В работе', { exact: true }).click()
  await form.getByRole('button', { name: 'Создать проект' }).click()
  await expect(page).toHaveURL(/\/dashboard\/projects\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  // Без репозитория: пустое состояние, синхронизировать нечего.
  await expect(page.getByRole('heading', { name: 'Репозиторий не подключён' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Обновить из GitHub' })).toHaveCount(0)

  for (const title of ['Макет', 'Вёрстка', 'Запуск']) {
    await page.getByLabel('Новый этап').fill(title)
    await page.getByRole('button', { name: 'Добавить' }).click()
    await expect(page.locator(`[data-stage="${title}"]`)).toBeVisible()
  }
  await page.getByRole('group', { name: 'Статус этапа «Макет»' }).getByRole('button', { name: 'Сделано' }).click()
  await page.getByRole('group', { name: 'Статус этапа «Вёрстка»' }).getByRole('button', { name: 'Делаю' }).click()
  await expect(page.getByText('Сделано 1 из 3')).toBeVisible()
  await page.getByRole('button', { name: /^Переместить «Запуск»/ }).press('Alt+ArrowUp')
  await expect.poll(() => titles(page)).toEqual(['Макет', 'Запуск', 'Вёрстка'])
  const stored = async () =>
    (await pool.query('select s.title, s.status from project_stages s join projects p on p.id = s.project_id where p.name = $1 order by s.position', [name])).rows.map((r) => `${r.title}:${r.status}`)
  await expect.poll(stored).toEqual(['Макет:done', 'Запуск:todo', 'Вёрстка:doing'])
  await page.reload()
  expect(await titles(page)).toEqual(['Макет', 'Запуск', 'Вёрстка'])
  await noOverflow(page)

  // Перетаскивание указателем: последний этап встаёт первым и сохраняется.
  // После reload страница может ещё не ожить, тогда первое движение пропадает: пробуем ещё раз.
  await expect(async () => {
    const from = (await page.getByRole('button', { name: /^Переместить «Вёрстка»/ }).boundingBox())!
    const to = (await page.locator('[data-stage="Макет"]').boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + from.width / 2, to.y, { steps: 20 })
    await page.mouse.up()
    await expect.poll(stored, { timeout: 3000 }).toEqual(['Вёрстка:doing', 'Макет:done', 'Запуск:todo'])
  }).toPass({ timeout: 15_000 })

  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await page.locator('[data-confirm-delete]').click()
  await expect(page).toHaveURL(/\/dashboard\/projects$/)
  await expect(page.locator(`[data-project-row="${name}"]`)).toHaveCount(0)
})

test('список, графики, отчёт за период, .md и сохранение в базу знаний', async ({ page }) => {
  const name = unique('Бот записи')
  await seed(name, { repo: 'e2e/demo', commits: 12 })
  await page.goto('/dashboard/projects')
  const row = page.locator(`[data-project-row="${name}"]`)
  await expect(row).toContainText('feat: запись на приём')
  await expect(row).toContainText('12 коммитов за 30 дней')
  await page.getByRole('group', { name: 'Фильтр по статусу' }).getByRole('button', { name: /^Идея/ }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('group', { name: 'Фильтр по статусу' }).getByRole('button', { name: /^В работе/ }).click()
  await noOverflow(page)
  // Нарушения CSP и ошибки консоли на странице с графиками.
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await row.click()

  await expect(page.locator('[data-report-total]')).toHaveText('12')
  for (const title of ['Год', 'Коммиты по дням', 'По часам', 'По дням недели', 'Типы работ']) await expect(page.locator(`[data-chart="${title}"]`)).toBeVisible()
  // Значение дня по нажатию и с клавиатуры; у читалок есть таблица.
  const daily = page.locator('[data-chart="Коммиты по дням"]')
  await daily.getByRole('group').press('ArrowLeft')
  await expect(daily.locator('[data-readout]')).toContainText('1 коммит,')
  await expect(daily.getByRole('table')).toBeAttached()
  const year = page.locator('[data-chart="Год"]')
  await year.locator('rect[data-day]').last().click()
  await expect(year.locator('[data-readout]')).toContainText('1 коммит,')
  await noOverflow(page)

  await page.getByRole('group', { name: 'Период' }).getByRole('button', { name: '7 дней' }).click()
  await expect(page.locator('[data-report-total]')).toHaveText('7')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Скачать .md' }).click()])
  expect(file.suggestedFilename()).toMatch(/^Отчёт .*\.md$/)
  const text = await readFile((await file.path())!, 'utf8')
  expect(text).toContain('- Коммитов: 7')

  await page.getByRole('button', { name: 'Сохранить в базу знаний' }).click()
  const link = page.getByRole('link', { name: 'Открыть страницу' })
  await expect(link).toBeVisible()
  pages.push((await link.getAttribute('href'))!.split('/').pop()!)
  expect(errors).toEqual([])
  await link.click()
  await expect(page.getByText('Коммитов: 7', { exact: false })).toBeVisible()
})

test('ошибка синхронизации видна в списке и на странице, сбой запроса не роняет экран', async ({ page }) => {
  const name = unique('Лендинг')
  const error = 'Репозиторий не найден или к нему нет доступа.'
  const id = await seed(name, { repo: 'e2e/missing', error })
  await page.goto('/dashboard/projects')
  await expect(page.locator(`[data-project-row="${name}"]`)).toContainText('Синхронизация не удалась')
  await page.goto(`/dashboard/projects/${id}`)
  await expect(page.locator('[data-sync]').getByRole('alert')).toHaveText(error)
  await expect(page.getByRole('heading', { name: 'Коммитов пока нет' })).toBeVisible()
  // Ответ кнопки от сервера без сети: репозиторий убрали, пока страница открыта.
  await pool.query('update projects set repo = null where id = $1', [id])
  await page.getByRole('button', { name: 'Обновить из GitHub' }).click()
  await expect(page.getByRole('button', { name: 'Обновить из GitHub' })).toHaveCount(0)
  await pool.query('update projects set repo = $2 where id = $1', [id, 'e2e/missing'])
  await page.reload()
  // Запрос action обрывается в браузере: сервер в GitHub не ходит.
  await page.route('**/dashboard/projects/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await page.getByRole('button', { name: 'Обновить из GitHub' }).click()
  await expect(page.locator('[data-sync]').getByRole('alert')).toContainText('Не удалось обновить')
  // Устаревшие данные: при открытии запрос уходит сам, без нажатия.
  await pool.query(`update project_sync set synced_at = now() - interval '2 hours' where project_id = $1`, [id])
  await page.reload()
  await expect(page.locator('[data-sync]').getByRole('alert')).toContainText('Не удалось обновить')
})
