import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { Pool } from 'pg'
import sharp from 'sharp'
import { TEST_DATABASE_URL } from '../setup/db'
import { ipFor } from './support/env'
import { installTma } from './support/tma-mock'
import { wav } from './support/wav'

// Вкладка «Музыка» в Mini App. Треки кладутся прямо в базу и хранилище fs; в Telegram ничего не уходит:
// маршрут отправки подменяется.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
test.describe.configure({ mode: 'serial' })

const pool = new Pool({ connectionString: TEST_DATABASE_URL })
const dir = (id: string) => path.resolve('.data/storage/private/music', id)
const made: string[] = []
const clean = async () => {
  await pool.query('delete from playlists')
  await pool.query('delete from tracks')
  await Promise.all(made.splice(0).map((id) => rm(dir(id), { recursive: true, force: true })))
}
test.beforeAll(clean)
test.afterAll(async () => {
  await clean()
  await pool.end()
})

async function seed(title: string, artist: string, cover = false) {
  const body = wav(30, 440)
  const { rows } = await pool.query<{ id: string }>(
    "insert into tracks (title, artist, duration, size, mime, status, cover) values ($1, $2, 30, $3, 'audio/wav', 'ready', $4) returning id",
    [title, artist, body.length, cover],
  )
  const id = rows[0].id
  made.push(id)
  await mkdir(dir(id), { recursive: true })
  await writeFile(path.join(dir(id), 'audio'), body)
  if (cover) await writeFile(path.join(dir(id), 'cover.webp'), await sharp({ create: { width: 800, height: 800, channels: 3, background: '#2457ff' } }).webp().toBuffer())
  return id
}

const problems: string[] = []
async function open(page: Page, info: TestInfo) {
  problems.length = 0
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  await page.addInitScript(() => {
    const w = window as unknown as { __audios: HTMLAudioElement[]; Audio: typeof Audio }
    w.__audios = []
    const Native = w.Audio
    w.Audio = function () {
      const a = new Native()
      w.__audios.push(a)
      return a
    } as unknown as typeof Audio
  })
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': ipFor(info) })
  await installTma(page)
  await page.goto('/tma')
  await page.getByRole('tab', { name: 'Музыка' }).click()
}
const audio = (page: Page) => page.evaluate(() => {
  const a = (window as unknown as { __audios: HTMLAudioElement[] }).__audios.at(-1)
  return a ? { src: a.src, time: a.currentTime, paused: a.paused } : null
})
const playing = async (page: Page) => {
  const from = (await audio(page))!.time
  await expect.poll(async () => (await audio(page))!.time).toBeGreaterThan(from + 0.3)
}
const mini = (page: Page) => page.locator('[data-mini]')
const full = (page: Page) => page.locator('[data-player-full]')
const tg = (page: Page) => page.evaluate(() => ({ back: window.__tg.back.visible, main: window.__tg.main.visible, swipes: window.__tg.swipes }))
const noScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('пустая библиотека: подсказка, как добавить', async ({ page }, info) => {
  await open(page, info)
  await expect(page.locator('[data-music-empty]')).toContainText('Пришлите боту аудиофайл')
  await expect(mini(page)).toHaveCount(0)
  expect(problems).toEqual([])
})

test('список, поиск, плейлист, музыка не прерывается при смене вкладки, большой плеер и BackButton', async ({ page }, info) => {
  const first = await seed('Город без карты', 'Линия 9', true)
  await seed('Последний автобус', 'Линия 9')
  await seed('Ночной деплой', '')
  const { rows } = await pool.query<{ id: string }>("insert into playlists (name, position) values ('Дорога', 0) returning id")
  await pool.query('insert into playlist_tracks (playlist_id, track_id, position) values ($1, $2, 0)', [rows[0].id, first])

  await open(page, info)
  const list = page.locator('.tm-row')
  await expect(list).toHaveCount(3)
  await expect(page.getByText('Играет, пока приложение открыто')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Найти трек' }).fill('автобус')
  await expect(list).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Найти трек' }).fill('')
  await page.getByRole('button', { name: 'Дорога' }).click()
  await expect(list).toHaveCount(1)
  await page.getByRole('button', { name: 'Вся музыка' }).click()
  await expect.poll(() => noScroll(page)).toBe(0)

  await page.getByRole('button', { name: 'Играть: Город без карты' }).click()
  await expect(mini(page).locator('.pl-names b')).toHaveText('Город без карты')
  await playing(page)
  expect((await audio(page))!.src).toContain(`/api/tma/music/${first}/stream?exp=`)
  // Обложка с подписью загрузилась, из неё берётся цвет.
  await expect.poll(() => mini(page).locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(800)

  await page.getByRole('tab', { name: 'Заметка' }).click()
  await expect(mini(page)).toBeVisible()
  await playing(page)
  expect(await tg(page)).toEqual({ back: false, main: true, swipes: true })

  await mini(page).getByRole('button', { name: 'Открыть плеер на весь экран' }).click()
  await expect(full(page)).toBeVisible()
  await expect.poll(() => tg(page)).toEqual({ back: true, main: false, swipes: false })
  await expect(full(page)).toContainText('Играет, пока приложение открыто')
  const slider = full(page).getByRole('slider', { name: 'Перемотка' })
  const box = (await slider.boundingBox())!
  await slider.click({ position: { x: box.width * 0.7, y: box.height / 2 } })
  await expect.poll(async () => (await audio(page))!.time).toBeGreaterThan(18)

  // BackButton закрывает плеер, вкладка остаётся той же.
  await page.evaluate(() => window.__tgClickBack())
  await expect(full(page)).toBeHidden()
  await expect(page.getByRole('tab', { name: 'Заметка' })).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => tg(page)).toEqual({ back: false, main: true, swipes: true })
  await playing(page)
  expect(problems).toEqual([])
})

test('отправить в чат: из списка и из большого плеера; отказ сервера показан текстом', async ({ page }, info) => {
  await open(page, info)
  const sent: { url: string; auth: string }[] = []
  let status = 200
  await page.route('**/api/tma/music/*/send', (r) => {
    sent.push({ url: r.request().url(), auth: r.request().headers().authorization ?? '' })
    return r.fulfill({ status, json: status === 200 ? { ok: true } : { error: 'Слишком часто. Подождите минуту.' } })
  })
  const toast = page.locator('.pl-toast')
  await page.getByRole('button', { name: 'Отправить в чат: Ночной деплой' }).click()
  await expect(toast).toHaveText('Отправлено в чат')
  expect(sent[0].auth).toMatch(/^tma .*hash=/)

  await page.getByRole('button', { name: 'Играть: Город без карты' }).click()
  await mini(page).getByRole('button', { name: 'Открыть плеер на весь экран' }).click()
  status = 429
  await full(page).getByRole('button', { name: 'Отправить в чат' }).click()
  await expect(toast).toHaveText('Слишком часто. Подождите минуту.')
  expect(sent).toHaveLength(2)
  await page.setViewportSize({ width: 360, height: 740 })
  await expect.poll(() => noScroll(page)).toBe(0)
})

test('initData истекла: список остаётся, подсказка открыть приложение заново', async ({ page }, info) => {
  await open(page, info)
  await expect(page.locator('.tm-row')).toHaveCount(3)
  await page.route('**/api/tma/music', (r) => r.fulfill({ status: 401, json: { error: 'unauthorized' } }))
  await page.getByRole('tab', { name: 'Заметка' }).click()
  await page.getByRole('tab', { name: 'Музыка' }).click()
  await expect(page.locator('p.alert')).toHaveText('Сеанс Telegram истёк. Закройте приложение и откройте снова.')
  await expect(page.locator('.tm-row')).toHaveCount(3)
})
