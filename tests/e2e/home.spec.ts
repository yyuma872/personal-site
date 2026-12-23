import { expect, test, type Page } from '@playwright/test'

// Главная по design/mockups/16-site.html. Здесь ответ POST /api/leads подменяется; настоящий приём — в leads.spec.ts.

function collectProblems(page: Page) {
  const problems: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text())
  })
  page.on('pageerror', (e) => problems.push(e.message))
  return problems
}

const live = (page: Page) => expect(page.locator('.lp')).toHaveAttribute('data-live', 'on', { timeout: 15_000 })
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
const trackX = (page: Page) => page.locator('#trk').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41)
const scrollToEl = (page: Page, selector: string, offset = 0) =>
  page.evaluate(([s, o]) => scrollTo({ top: document.querySelector(s as string)!.getBoundingClientRect().top + scrollY + (o as number), behavior: 'instant' }), [selector, offset] as const)

// Прокрутка страницы, при которой карточка ленты встаёт по центру экрана.
async function toCard(page: Page, card: string) {
  await live(page)
  await page.evaluate((s) => {
    const el = document.querySelector<HTMLElement>(s)!
    const works = document.querySelector('#works')!.getBoundingClientRect().top + scrollY
    const width = document.documentElement.clientWidth
    scrollTo({ top: works + Math.max(0, el.offsetLeft + el.offsetWidth / 2 - width / 2) * (width <= 820 ? 1.25 : 1), behavior: 'instant' })
  }, card)
  await expect
    .poll(() => page.locator(card).evaluate((el) => Math.abs(el.getBoundingClientRect().x + el.getBoundingClientRect().width / 2 - innerWidth / 2)))
    .toBeLessThan(page.viewportSize()!.width * 0.25)
}

async function fillForm(page: Page) {
  await live(page)
  await scrollToEl(page, '#form')
  await page.locator('#nm').fill('Айдана')
  await page.locator('#ct').fill('@aidana')
  await page.locator('#tx').fill('Нужен бот для записи')
  await page.locator('#form .kind label', { hasText: /^Бот$/ }).click()
  await page.locator('#ag').check()
}
const send = (page: Page) => page.locator('#form button[type=submit]')

for (const [locale, h1, title] of [
  ['ru', 'DEPLOY: сайты, Telegram-боты и Mini Apps на заказ', /разработчик из Казахстана/],
  ['en', 'DEPLOY: custom websites, Telegram bots and Mini Apps', /developer from Kazakhstan/],
] as const) {
  test(`${locale}: заголовок и SEO, консоль чистая и нет горизонтальной прокрутки на всей высоте`, async ({ page }) => {
    const problems = collectProblems(page)
    await page.goto(`/${locale}`)
    await live(page)
    await expect(page).toHaveTitle(title)
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('h1')).toHaveText(h1)
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{40,}/)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    for (let y = 0; y <= height; y += 600) {
      await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y)
      await page.waitForTimeout(60)
      await noOverflow(page)
    }
    expect(problems).toEqual([])
  })
}

test('DEPLOY собирается из квадратиков, на телефоне их меньше', async ({ page }) => {
  const count = async (width: number, height: number) => {
    await page.setViewportSize({ width, height })
    await page.goto('/ru')
    await live(page)
    return Number(await page.locator('#stage').getAttribute('data-particles'))
  }
  const wide = await count(1440, 900)
  const narrow = await count(390, 844)
  expect(narrow).toBeGreaterThan(500)
  expect(narrow).toBeLessThan(wide)
})

test('сцена: «Сайты», «Боты», «Mini Apps» сменяют друг друга по прокрутке', async ({ page }) => {
  await page.goto('/ru')
  await live(page)
  const intro = await page.evaluate(() => document.querySelector('#works')!.getBoundingClientRect().top - document.querySelector('#wk')!.getBoundingClientRect().top)
  const at = (q: number) =>
    page.evaluate(([q, intro]) => {
      const length = document.querySelector<HTMLElement>('#stage')!.offsetHeight - document.querySelector<HTMLElement>('#pin')!.offsetHeight - intro
      scrollTo({ top: (q / 3.12) * length, behavior: 'instant' })
    }, [q, intro] as const)
  for (const [q, heading] of [[1.12, 'Сайты'], [2.1, 'Боты'], [3.1, 'Mini Apps']] as const) {
    await at(q)
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeInViewport()
    await expect(page.locator('.act h2').filter({ hasText: heading })).toBeVisible()
  }
})

test('поворот вбок: лента въезжает справа и доезжает до карточки «Все работы»', async ({ page }) => {
  await page.goto('/ru')
  await live(page)
  await scrollToEl(page, '#works', -300)
  await expect.poll(() => trackX(page)).toBeGreaterThan(50)
  await scrollToEl(page, '#works')
  await expect.poll(() => trackX(page).then(Math.abs)).toBeLessThan(2)
  await toCard(page, '.b5')
  await expect.poll(() => trackX(page)).toBeLessThan(-500)
  const card = page.locator('.b5')
  await expect(card.locator('h3')).toHaveText('Все работыв портфолио')
  await noOverflow(page)
  await card.getByRole('link', { name: 'Смотреть все' }).click()
  await expect(page).toHaveURL(/\/ru\/portfolio$/)
})

test('запись на время: занятое недоступно, выбранное подтверждается', async ({ page }) => {
  await page.goto('/ru')
  await toCard(page, '.b3')
  const slots = page.getByRole('group', { name: 'Время приёма' })
  await expect(slots.getByRole('button', { name: '9:30' })).toBeDisabled()
  await slots.getByRole('button', { name: '10:00' }).click()
  await expect(slots.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-slot-status]')).toHaveText('Записали на 10:00. Напоминание придёт за день.')
})

test('бот отвечает на выбранную кнопку', async ({ page }) => {
  await page.goto('/ru')
  await toCard(page, '.b2')
  await page.locator('.opts button', { hasText: 'Цена' }).click()
  await expect(page.locator('.log .m.o').last()).toHaveText('Цена')
  await expect(page.locator('.log .m.i').last()).toContainText('после короткого разговора')
  await expect(page.locator('.opts button')).toHaveText(['Да, пришлите', 'Сначала сроки'])
})

test.describe('форма заявки', () => {
  test('пустая не уходит: ошибки у полей, фокус на первой', async ({ page }) => {
    let requests = 0
    await page.route('**/api/leads', (route) => {
      requests++
      return route.abort()
    })
    await page.goto('/ru')
    await live(page)
    await scrollToEl(page, '#form')
    await send(page).click()
    await expect(page.locator('#err-name')).toHaveText('Напишите, как к вам обращаться')
    await expect(page.locator('#err-contact')).toHaveText('Укажите, куда ответить')
    await expect(page.locator('#err-consent')).toHaveText('Без согласия отправить заявку нельзя')
    await expect(page.locator('#nm')).toBeFocused()
    await expect(page.locator('#nm')).toHaveAttribute('aria-invalid', 'true')
    expect(requests).toBe(0)
  })

  test('отправка: тело по контракту, состояние «Отправляю», потом «Заявка принята»', async ({ page }) => {
    let body: unknown
    let release = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/api/leads', async (route) => {
      body = route.request().postDataJSON()
      await gate
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{"ok":true}' })
    })
    await page.goto('/ru')
    await fillForm(page)
    await send(page).click()
    await expect(send(page)).toBeDisabled()
    await expect(send(page)).toHaveText('Отправляю…')
    release()
    await expect(page.locator('[data-lead-done]')).toContainText('Заявка принята')
    await expect(page.locator('[data-lead-done]')).toBeFocused()
    expect(body).toEqual({ kind: 'bot', name: 'Айдана', contact: '@aidana', task: 'Нужен бот для записи', consent: true, locale: 'ru', website: '' })
  })

  for (const [status, text] of [[500, 'Не получилось отправить'], [429, 'Слишком много заявок']] as const) {
    test(`ответ ${status}: текст ошибки, ссылка на Telegram, введённое на месте`, async ({ page }) => {
      await page.route('**/api/leads', (route) => route.fulfill({ status, contentType: 'application/json', body: '{"error":"server"}' }))
      await page.goto('/ru')
      await fillForm(page)
      await send(page).click()
      const fail = page.locator('[data-lead-fail]')
      await expect(fail).toContainText(text)
      await expect(fail.locator('a[data-order]')).toHaveAttribute('href', /^https:\/\/t\.me\/\w+\?text=%D0/)
      await expect(page.locator('#nm')).toHaveValue('Айдана')
      await expect(page.locator('#tx')).toHaveValue('Нужен бот для записи')
      await expect(page.locator('#ag')).toBeChecked()
      await expect(send(page)).toBeEnabled()
    })
  }

  test('политика открывается в новой вкладке, соглашение в окне: форма не стирается', async ({ page, context }) => {
    await page.goto('/ru')
    await fillForm(page)
    const tab = context.waitForEvent('page')
    await page.locator('#form .ok a').click()
    await expect(await tab).toHaveURL(/\/ru\/privacy$/)
    await page.locator('#form .ok button').click()
    const dialog = page.getByRole('dialog', { name: 'Пользовательское соглашение' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Закрыть' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('#nm')).toHaveValue('Айдана')
    await expect(page.locator('#ag')).toBeChecked()
  })
})

test('ссылки «обо мне» и футера ведут на резюме и политику', async ({ page }) => {
  await page.goto('/en')
  await expect(page.locator('#me').getByRole('link', { name: 'Resume' })).toHaveAttribute('href', '/en/resume')
  await expect(page.locator('#ask footer').getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/en/privacy')
  await expect(page.locator('#ask footer')).toContainText('© 2026 DEPLOY')
})

test('/#ask с другой страницы попадает в раздел заявки', async ({ page }) => {
  for (const enter of [
    async () => void (await page.goto('/ru#ask')),
    async () => {
      await page.goto('/ru/resume')
      await page.locator('#rail a[href="/ru#ask"], #dock .mid a').filter({ visible: true }).click()
    },
  ]) {
    await enter()
    await live(page)
    await expect.poll(() => page.locator('#ask').evaluate((el) => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(3)
  }
})

test.describe('без движения', () => {
  test.use({ reducedMotion: 'reduce' })
  test('лента листается сама по себе, самолётик и рельеф стоят, консоль чистая', async ({ page }) => {
    const problems = collectProblems(page)
    await page.goto('/ru')
    await live(page)
    await expect(page.locator('.lp')).toHaveClass(/flat/)
    await scrollToEl(page, '#hpin')
    await page.locator('#hpin').evaluate((el) => (el.scrollLeft = 600))
    expect(await page.locator('#hpin').evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    expect(await trackX(page)).toBe(0)
    await scrollToEl(page, '#ask')
    await page.waitForTimeout(300)
    const shot = () => page.locator('#plane').evaluate((c) => (c as HTMLCanvasElement).toDataURL())
    const before = await shot()
    await page.waitForTimeout(500)
    expect(await shot()).toBe(before)
    await noOverflow(page)
    expect(problems).toEqual([])
  })
})

test('смена языка пересобирает главную без ошибок', async ({ page }) => {
  const problems = collectProblems(page)
  await page.goto('/ru')
  await live(page)
  const phone = page.viewportSize()!.width <= 820
  if (phone) await page.locator('#burger').click()
  await page.locator(phone ? '#dock' : '#rail').getByRole('button', { name: 'EN' }).click()
  await expect(page).toHaveURL(/\/en$/)
  await live(page)
  await expect(page.locator('.sum')).toHaveText('Custom websites, Telegram bots and Mini Apps')
  await expect.poll(async () => Number(await page.locator('#stage').getAttribute('data-particles'))).toBeGreaterThan(500)
  await scrollToEl(page, '#works')
  await expect.poll(() => trackX(page).then(Math.abs)).toBeLessThan(2)
  expect(problems).toEqual([])
})

test.describe('без JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('заголовок, услуги, работы, форма и ссылки читаются', async ({ page }) => {
    await page.goto('/ru')
    await expect(page.locator('h1')).toBeVisible()
    for (const name of ['Сайты', 'Боты', 'Mini Apps', 'Работы', 'Расскажите о задаче']) {
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    }
    await expect(page.locator('.b1 h3')).toHaveText('Лендинг услуги')
    await expect(page.locator('#nm')).toBeVisible()
    await expect(page.locator('#form .nojs a')).toHaveAttribute('href', /^https:\/\/t\.me\//)
    await expect(page.locator('#me').getByRole('link', { name: 'Резюме' })).toHaveAttribute('href', '/ru/resume')
  })
})
