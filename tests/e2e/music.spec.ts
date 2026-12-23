import { expect, test, type Page } from '@playwright/test'
import { Pool } from 'pg'
import sharp from 'sharp'
import { TEST_DATABASE_URL } from '../setup/db'
import { OWNER_SESSION } from './support/env'
import { wav } from './support/wav'

// Плеер в кабинете. Звук здесь же и генерируется (WAV), хранилище fs: загрузка идёт через свой маршрут.
// Библиотека одна на владельца, поэтому тесты по очереди в одном проекте; телефон проверяется внутри.
test.use({ storageState: OWNER_SESSION })
test.describe.configure({ mode: 'serial' })

const pool = new Pool({ connectionString: TEST_DATABASE_URL })
const clean = async () => {
  await pool.query('delete from playlists')
  await pool.query('delete from tracks')
  await pool.query('delete from dashboard_layout')
  await pool.query("delete from pages where title like 'Музыка E2E%'")
}
test.beforeAll(clean)
test.afterAll(async () => {
  await clean()
  await pool.end()
})

const file = (name: string, seconds = 40, hz = 440) => ({ name, mimeType: 'audio/wav', buffer: wav(seconds, hz) })

// WAV с тегами ID3 (чанк «id3 ») и обложкой внутри.
async function tagged(name: string) {
  const picture = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#e0342b' } }).png().toBuffer()
  const frame = (id: string, body: Buffer) => {
    const head = Buffer.alloc(10)
    head.write(id)
    head.writeUInt32BE(body.length, 4)
    return Buffer.concat([head, body])
  }
  const text = (id: string, value: string) => frame(id, Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(value, 'utf16le')]))
  const frames = Buffer.concat([
    text('TIT2', 'Красный телефон'),
    text('TPE1', 'Парковка'),
    text('TALB', 'Первый этаж'),
    frame('APIC', Buffer.concat([Buffer.from('\0image/png\0\x03\0', 'latin1'), picture])),
  ])
  const header = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0])
  for (let i = 0; i < 4; i++) header[9 - i] = (frames.length >> (7 * i)) & 0x7f
  const tag = Buffer.concat([header, frames, Buffer.alloc(frames.length % 2)])
  const chunk = Buffer.alloc(8)
  chunk.write('id3 ')
  chunk.writeUInt32LE(tag.length, 4)
  const out = Buffer.concat([wav(20, 500), chunk, tag])
  out.writeUInt32LE(out.length - 8, 4)
  return { name, mimeType: 'audio/wav', buffer: out }
}

// Что нарушило CSP и что упало в консоль. Плюс перехват audio: он не в DOM.
const problems: string[] = []
test.beforeEach(async ({ page }) => {
  problems.length = 0
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  await page.addInitScript(() => {
    const w = window as unknown as { __audios: HTMLAudioElement[]; __strokes: number; Audio: typeof Audio }
    w.__audios = []
    const Native = w.Audio
    w.Audio = function () {
      const a = new Native()
      w.__audios.push(a)
      return a
    } as unknown as typeof Audio
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP ${e.violatedDirective} ${e.blockedURI} ${location.pathname} ${e.sourceFile}:${e.lineNumber}:${e.columnNumber}`))
    w.__strokes = 0
    const stroke = CanvasRenderingContext2D.prototype.stroke
    CanvasRenderingContext2D.prototype.stroke = function (...args: unknown[]) {
      w.__strokes++
      return Reflect.apply(stroke, this, args)
    }
  })
})
// «Портфолио» и без плеера даёт один такой отчёт: zod проверяет, доступен ли eval (src/lib/works.ts в клиентской форме).
test.afterEach(() => expect(problems.filter((p) => !p.startsWith('CSP script-src eval /dashboard/portfolio '))).toEqual([]))

type Probe = { src: string; time: number; paused: boolean; rate: number; count: number }
const audio = (page: Page) =>
  page.evaluate((): Probe | null => {
    const all = (window as unknown as { __audios: HTMLAudioElement[] }).__audios.filter((a) => a.src.includes('/api/music/'))
    const a = all.at(-1)
    return a ? { src: a.src, time: a.currentTime, paused: a.paused, rate: a.playbackRate, count: all.length } : null
  })
const playing = async (page: Page) => {
  const from = (await audio(page))!.time
  await expect.poll(async () => (await audio(page))!.time).toBeGreaterThan(from + 0.3)
  expect((await audio(page))!.paused).toBe(false)
}
const mini = (page: Page) => page.locator('[data-mini]')
const full = (page: Page) => page.locator('[data-player-full]')
const title = (page: Page) => mini(page).locator('.pl-names b')
const row = (page: Page, name: string) => page.locator(`.mu-row[data-track="${name}"]`)
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Разделы' }).getByRole('link', { name })
const noScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('пустой раздел, загрузка трёх файлов через свой маршрут', async ({ page }) => {
  await page.goto('/dashboard/music')
  await expect(page.locator('[data-music-empty]')).toBeVisible()
  await expect(mini(page)).toHaveCount(0)
  await expect(page.getByText('Избранн')).toHaveCount(0)

  const puts: number[] = []
  page.on('response', (r) => r.request().method() === 'PUT' && /\/api\/music\/.+\/upload$/.test(r.url()) && puts.push(r.status()))
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Добавить музыку' }).click()
  await (await chooser).setFiles([file('Линия 9 - Город без карты.wav'), file('Линия 9 - Последний автобус.wav', 30, 330), file('Ночной деплой.wav', 30, 550)])

  await expect(page.locator('.mu-row')).toHaveCount(3, { timeout: 30_000 })
  await expect(row(page, 'Город без карты')).toContainText('Линия 9')
  await expect(row(page, 'Город без карты')).toContainText('0:40')
  await expect(row(page, 'Ночной деплой')).toContainText('Неизвестный исполнитель')
  await expect(page.locator('[data-upload="done"]')).toHaveCount(3)
  expect(puts).toEqual([204, 204, 204])
  // Файл не аудио: строка с причиной, ничего не добавилось.
  await page.locator('[data-music-files]').setInputFiles({ name: 'заметки.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
  await expect(page.locator('[data-upload="error"]')).toContainText('не аудио')
  await page.locator('[data-upload="error"]').getByRole('button', { name: 'Убрать' }).click()
  // Перетаскивание файла в раздел.
  const dropped = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer()
    data.items.add(new File([new Uint8Array(bytes)], 'Перетащенный.wav', { type: 'audio/wav' }))
    return data
  }, [...wav(5, 200)])
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: dropped })
  await expect(page.getByText('Отпустите, чтобы добавить')).toBeVisible()
  await page.dispatchEvent('body', 'drop', { dataTransfer: dropped })
  await expect(row(page, 'Перетащенный')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Действия: Перетащенный' }).click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await page.getByRole('button', { name: 'Удалить навсегда' }).click()
  await expect(page.locator('.mu-row')).toHaveCount(3)
  // До нажатия музыка не включается.
  expect(await audio(page)).toBeNull()
})

test('музыка идёт через все разделы, перемотка, следующий, очередь, клавиши', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/dashboard/music')
  await page.getByRole('button', { name: 'Играть: Город без карты' }).click()
  await expect(title(page)).toHaveText('Город без карты')
  await playing(page)
  // Волна досчитывается в фоне и сохраняется.
  await expect.poll(async () => (await pool.query('select count(*)::int n from tracks where wave is not null')).rows[0].n, { timeout: 15_000 }).toBeGreaterThan(0)

  const first = await audio(page)
  for (const name of ['Главная', 'Документы', 'База знаний', 'Портфолио', 'Проекты', 'Настройки', 'Музыка']) {
    await page.getByRole('link', { name, exact: true }).first().click()
    await expect(page.getByRole('link', { name, exact: true }).first()).toHaveAttribute('aria-current', 'page')
    await expect(mini(page)).toBeVisible()
    await playing(page)
  }
  expect((await audio(page))!.count).toBe(first!.count)

  // Большой плеер: перемотка с клавиатуры и пальцем по волне, следующий, очередь.
  await mini(page).getByRole('button', { name: 'Открыть плеер на весь экран' }).click()
  await expect(full(page)).toBeVisible()
  await expect(page.locator('.shell-main')).toHaveAttribute('inert', '')
  const slider = full(page).getByRole('slider', { name: 'Перемотка' })
  const before = (await audio(page))!.time
  await slider.press('ArrowRight')
  await expect.poll(async () => (await audio(page))!.time).toBeGreaterThan(before + 4.5)
  const box = (await slider.boundingBox())!
  await slider.click({ position: { x: box.width * 0.75, y: box.height / 2 } })
  await expect.poll(async () => (await audio(page))!.time).toBeGreaterThan(25)

  await full(page).getByRole('button', { name: 'Очередь', exact: true }).click()
  const queue = full(page).locator('.pl-queue')
  await expect(queue.locator('.pl-q')).toHaveCount(2)
  const names = () => queue.locator('.pl-q b').allTextContents()
  const was = await names()
  await queue.getByRole('button', { name: `Выше: ${was[1]}` }).click()
  expect(await names()).toEqual([was[1], was[0]])
  await page.keyboard.press('Escape')
  await expect(queue).not.toHaveClass(/\bon\b/)
  await full(page).getByRole('button', { name: 'Следующий' }).click()
  await expect(title(page)).toHaveText(was[1])
  await playing(page)

  // Настройки: скорость.
  await full(page).getByRole('button', { name: 'Настройки плеера' }).click()
  await full(page).getByRole('button', { name: '1.25×' }).click()
  expect((await audio(page))!.rate).toBe(1.25)
  await full(page).getByRole('button', { name: '1×' }).click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(full(page)).toBeHidden()

  // Клавиши, когда фокус ни на чём.
  await page.locator('body').click({ position: { x: 1400, y: 20 } })
  await page.keyboard.press('Space')
  await expect.poll(async () => (await audio(page))!.paused).toBe(true)
  // На паузе холст не перерисовывается.
  await page.waitForTimeout(1500)
  const strokes = () => page.evaluate(() => (window as unknown as { __strokes: number }).__strokes)
  const still = await strokes()
  await page.waitForTimeout(600)
  expect(await strokes()).toBe(still)
  await page.keyboard.press('Space')
  await playing(page)
  const current = await title(page).textContent()
  await page.keyboard.press('n')
  await expect(title(page)).not.toHaveText(current!)
})

test('пробел не мешает в редакторе базы знаний и в сейфе', async ({ page }) => {
  await page.goto('/dashboard/music')
  await page.getByRole('button', { name: 'Играть: Город без карты' }).click()
  await playing(page)

  await nav(page, 'База знаний').click()
  await page.getByRole('button', { name: 'Новая страница', exact: true }).first().click()
  await page.waitForURL(/\/dashboard\/knowledge\/[0-9a-f-]{36}$/)
  await page.getByLabel('Название страницы').fill('Музыка E2E')
  const editor = page.locator('[data-editor] [contenteditable="true"]').first()
  await editor.click()
  await page.keyboard.type('раз два n p три')
  await expect(editor).toContainText('раз два n p три')
  await expect(title(page)).toHaveText('Город без карты')
  await playing(page)
  await expect(page.locator('[data-save-status]')).toHaveAttribute('data-state', 'saved', { timeout: 8000 })

  await page.getByRole('button', { name: 'Создать в корне' }).click()
  await page.getByRole('menuitem', { name: 'Защищённая запись' }).click()
  const password = page.locator('[data-vault-dialog]').getByLabel('Новый мастер-пароль')
  await password.pressSequentially('раз два n')
  await expect(password).toHaveValue('раз два n')
  await expect(title(page)).toHaveText('Город без карты')
  await playing(page)
})

test('перезагрузка помнит трек и позицию без автозапуска, выход останавливает', async ({ page }) => {
  await page.goto('/dashboard/music')
  await page.getByRole('button', { name: 'Играть: Последний автобус' }).click()
  await playing(page)
  await mini(page).getByRole('button', { name: 'Открыть плеер на весь экран' }).click()
  await full(page).getByRole('slider', { name: 'Перемотка' }).press('ArrowRight')
  await full(page).getByRole('slider', { name: 'Перемотка' }).press('ArrowRight')
  await full(page).getByRole('button', { name: 'Свернуть' }).click()
  await mini(page).getByRole('button', { name: 'Пауза' }).click()

  await page.reload()
  await expect(title(page)).toHaveText('Последний автобус')
  await expect(mini(page).locator('[data-time]')).toHaveText(/0:1\d/)
  expect(await audio(page)).toBeNull()
  await mini(page).getByRole('button', { name: 'Играть' }).click()
  await expect.poll(async () => (await audio(page))?.time ?? 0).toBeGreaterThan(9)
  await playing(page)

  // Кнопка «Выйти» останавливает плеер. Сам запрос выхода подменяем, чтобы не погасить общую сессию тестов.
  await nav(page, 'Главная').click()
  await page.route('**/api/auth/sign-out', (r) => r.fulfill({ json: { success: true } }))
  await page.getByRole('link', { name: 'Настройки' }).click()
  await playing(page)
  const handle = await page.evaluateHandle(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios.filter((a) => a.src.includes('/api/music/')).at(-1)!)
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect.poll(() => handle.evaluate((a) => a.paused && !a.getAttribute('src'))).toBe(true)
})

test('плейлист, играть следующим, правка, удаление', async ({ page }) => {
  await page.goto('/dashboard/music')
  await page.getByRole('button', { name: 'Новый плейлист' }).click()
  await page.getByLabel('Название', { exact: true }).fill('Дорога')
  await page.getByRole('button', { name: 'Создать' }).click()
  await expect(page.locator('.mu-list[aria-pressed="true"]')).toContainText('Дорога')
  await expect(page.getByText('В этом плейлисте пока пусто')).toBeVisible()

  await page.locator('.mu-list', { hasText: 'Вся музыка' }).click()
  await page.getByRole('button', { name: 'Действия: Ночной деплой' }).click()
  await page.getByRole('button', { name: 'В плейлист' }).click()
  await page.locator('dialog').getByRole('button', { name: 'Дорога' }).click()
  await expect(page.locator('.mu-list', { hasText: 'Дорога' })).toContainText('1 трек')

  await page.getByRole('button', { name: 'Действия: Ночной деплой' }).click()
  await page.getByRole('button', { name: 'Изменить' }).click()
  await page.getByLabel('Название', { exact: true }).fill('Ночной релиз')
  await page.getByLabel('Исполнитель').fill('Сервер молчит')
  await page.getByRole('button', { name: 'Сохранить' }).click()
  await expect(row(page, 'Ночной релиз')).toContainText('Сервер молчит')

  await page.getByRole('searchbox', { name: 'Поиск' }).fill('автобус')
  await expect(page.locator('.mu-row')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Поиск' }).fill('')

  await page.getByRole('button', { name: 'Играть: Город без карты' }).click()
  await page.getByRole('button', { name: 'Играть следующим: Ночной релиз' }).click()
  await mini(page).getByRole('button', { name: 'Следующий' }).click()
  await expect(title(page)).toHaveText('Ночной релиз')

  // Удалили играющий трек: плеер замолкает и прячется.
  await page.getByRole('button', { name: 'Действия: Ночной релиз' }).click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await page.getByRole('button', { name: 'Удалить навсегда' }).click()
  await expect(page.locator('.mu-row')).toHaveCount(2)
  await expect(mini(page)).toHaveCount(0)
  await expect(page.locator('.mu-list', { hasText: 'Дорога' })).toContainText('0 треков')

  await page.locator('.mu-list', { hasText: 'Дорога' }).click()
  await page.getByRole('button', { name: 'Удалить плейлист' }).click()
  await page.locator('dialog').getByRole('button', { name: 'Удалить плейлист' }).click()
  await expect(page.locator('.mu-list', { hasText: 'Дорога' })).toHaveCount(0)
})

test('блок на главной: добавляется, играет, в L кнопки на всю ширину', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/dashboard')
  await expect(page.locator('[data-widget="player"]')).toHaveCount(0)
  await page.locator('[data-edit-layout]').click()
  await page.locator('[data-widget-add]').click()
  await page.locator('[data-widget-type="player"]').click()
  const tile = page.locator('[data-widget="player"]')
  await expect(tile).toHaveAttribute('data-size', 'M')
  const grip = tile.locator('.tile-grip')
  await grip.press('ArrowRight')
  await expect(tile).toHaveAttribute('data-size', 'L')
  await page.locator('[data-edit-layout]').click()
  await expect(page.locator('[data-edit-layout]')).toHaveText('Изменить блоки')

  const w = tile.locator('[data-player-widget]')
  const widths = await w.locator('.pl-ctl button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
  const whole = (await w.boundingBox())!.width
  expect(widths.reduce((a, b) => a + b, 16)).toBeGreaterThan(whole - 2)
  await w.getByRole('button', { name: 'Играть' }).click()
  await playing(page)
  await expect(w.getByRole('button', { name: 'Пауза' })).toBeVisible()
})

test.describe('телефон', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('нижнее меню с «Ещё», мини-плеер над ним, большой плеер карточкой', async ({ page }) => {
    await page.goto('/dashboard')
    const bar = page.getByRole('navigation', { name: 'Разделы' })
    for (const name of ['Главная', 'База знаний', 'Проекты', 'Музыка']) await expect(bar.getByRole('link', { name })).toBeVisible()
    for (const name of ['Документы', 'Портфолио']) await expect(bar.getByRole('link', { name })).toBeHidden()

    for (const [name, path] of [['Документы', 'documents'], ['Портфолио', 'portfolio'], ['Настройки', 'settings']]) {
      await bar.getByRole('button', { name: 'Ещё' }).click()
      await page.getByRole('navigation', { name: 'Другие разделы' }).getByRole('link', { name }).click()
      await page.waitForURL(`**/dashboard/${path}`)
      await expect(page.locator('dialog[open]')).toHaveCount(0)
    }

    await bar.getByRole('link', { name: 'Музыка' }).click()
    await page.getByRole('button', { name: /^Играть: / }).first().click()
    await playing(page)
    const [m, n] = [(await mini(page).boundingBox())!, (await page.locator('[data-shell-sidebar]').boundingBox())!]
    expect(m.y + m.height).toBeLessThanOrEqual(n.y)
    // Последняя строка списка прокручивается выше мини-плеера.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    const last = (await page.locator('.mu-row').last().boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual(m.y)

    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 780 })
      expect(await noScroll(page)).toBe(0)
      await mini(page).getByRole('button', { name: 'Открыть плеер на весь экран' }).click()
      await expect(full(page)).toHaveClass(/\bph\b/)
      await expect(full(page).getByRole('button', { name: 'Повтор' })).toBeInViewport({ ratio: 1 })
      await expect(full(page).getByRole('button', { name: 'Настройки плеера' })).toBeInViewport({ ratio: 1 })
      await full(page).getByRole('button', { name: 'Свернуть' }).click()
      await expect(full(page)).toBeHidden()
    }

    // Жесты сцены: вбок следующий трек, вниз свернуть.
    await mini(page).getByRole('button', { name: 'Открыть плеер на весь экран' }).click()
    const heading = full(page).getByRole('heading', { level: 2 })
    const was = await heading.textContent()
    const swipe = async (dx: number, dy: number) => {
      const box = (await full(page).locator('.pl-artw').boundingBox())!
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 8 })
      await page.mouse.up()
    }
    await page.waitForTimeout(700) // лист доехал
    await swipe(-150, 0)
    await expect(heading).not.toHaveText(was!)
    await page.waitForTimeout(400)
    await swipe(0, 220)
    await expect(full(page)).toBeHidden()
  })
})

test('название, исполнитель, альбом и обложка берутся из тегов файла', async ({ page }) => {
  await page.goto('/dashboard/music')
  await page.locator('[data-music-files]').setInputFiles(await tagged('01.wav'))
  const added = row(page, 'Красный телефон')
  await expect(added).toContainText('Парковка')
  await expect(added).toContainText('Первый этаж')
  await expect(added.locator('img')).toHaveJSProperty('naturalWidth', 800)
  await page.getByRole('button', { name: 'Играть: Красный телефон' }).click()
  await mini(page).getByRole('button', { name: 'Открыть плеер на весь экран' }).click()
  // Цвет волны взят из картинки.
  await expect.poll(() => full(page).evaluate((e) => (e as HTMLElement).style.getPropertyValue('--c'))).toMatch(/^#f[0-9a-f]{5}$/)
})

test('на странице входа плеера нет', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  await page.goto('/dashboard/login')
  await expect(page.getByLabel('Пароль', { exact: true })).toBeVisible()
  await expect(page.locator('[data-mini], [data-player-full]')).toHaveCount(0)
  await context.close()
})

test('кнопка «Отправить в чат»: в меню трека и в большом плеере', async ({ page }) => {
  await page.goto('/dashboard/music')
  // До настоящего Telegram не доходим: обрываем server action, проверяем кнопку и сообщение.
  await page.route('**/dashboard/music', (r) => (r.request().method() === 'POST' && r.request().postData()?.includes(sent) ? r.abort() : r.continue()))
  const { rows } = await pool.query<{ id: string }>("select id from tracks where title = 'Город без карты'")
  const sent = rows[0].id
  const toast = page.locator('.pl-toast')
  await page.getByRole('button', { name: 'Действия: Город без карты' }).click()
  await page.locator('dialog').getByRole('button', { name: 'Отправить в чат' }).click()
  await expect(toast).toHaveText('Нет связи с сервером. Попробуйте ещё раз.')
  await page.getByRole('button', { name: 'Играть: Город без карты' }).click()
  await mini(page).getByRole('button', { name: 'Открыть плеер на весь экран' }).click()
  await expect(full(page).getByRole('button', { name: 'Отправить в чат' })).toBeEnabled()
  problems.splice(0, problems.length, ...problems.filter((p) => !p.includes('net::ERR_FAILED')))
})
