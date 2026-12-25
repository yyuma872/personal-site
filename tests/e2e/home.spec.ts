import { expect, test, type Page } from '@playwright/test'
import { E2E_ON_URL } from './support/env'

// Главная по design/mockups/16-site.html. Основной сервер работает без хранения заявок (LEADS_STORE=off);
// форма с хранением проверяется на копии с on, ответ POST /api/leads подменяется; настоящий приём — в leads.spec.ts.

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

test.describe('форма без хранения (LEADS_STORE=off)', () => {
  // В Telegram не ходим: t.me отвечает заглушкой, проверяем адрес.
  test.beforeEach(async ({ context }) => {
    await context.route('https://t.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }))
  })

  async function fill(page: Page) {
    await live(page)
    await scrollToEl(page, '#form')
    await page.locator('#nm').fill('Айдана')
    await page.locator('#tx').fill('Нужен бот для записи')
    await page.locator('#form .kind label', { hasText: /^Бот$/ }).click()
  }

  test('ни контакта, ни галочки: только строка про Telegram и ссылки на документы', async ({ page }) => {
    await page.goto('/ru')
    await live(page)
    await expect(page.locator('#ct, #ag')).toHaveCount(0)
    await expect(page.locator('#form')).toHaveAttribute('method', 'dialog')
    await expect(page.locator('#form .acts a')).toHaveCount(0)
    await expect(page.locator('#form .offnote')).toContainText('Откроется Telegram с готовым сообщением. Сайт ничего не сохраняет')
    await expect(page.locator('#form .offnote a')).toHaveText(['Политика', 'Соглашение'])
    expect(await page.locator('#form .offnote a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(['/ru/privacy', '/ru/terms'])
  })

  test('без имени не открывается: ошибка и фокус на поле', async ({ page, context }) => {
    await page.goto('/ru')
    await live(page)
    await scrollToEl(page, '#form')
    await send(page).click()
    await expect(page.locator('#err-name')).toHaveText('Напишите, как к вам обращаться')
    await expect(page.locator('#nm')).toBeFocused()
    expect(context.pages()).toHaveLength(1)
  })

  test('открывает Telegram с готовым сообщением, введённое на сервер не уходит', async ({ page, context }) => {
    const sent: string[] = []
    context.on('request', (r) => {
      if (!r.url().startsWith('https://t.me/')) sent.push(`${r.method()} ${decodeURIComponent(r.url())} ${r.postData() ?? ''}`)
    })
    await page.goto('/ru')
    await fill(page)
    const popup = context.waitForEvent('page')
    await send(page).click()
    const url = new URL((await popup).url())
    expect(url.host).toBe('t.me')
    expect(url.searchParams.get('text')).toBe('Здравствуйте! Хочу обсудить проект.\nЧто нужно: Бот\nИмя: Айдана\nЗадача: Нужен бот для записи')

    const done = page.locator('[data-lead-done]')
    await expect(done).toContainText('Осталось отправить сообщение в Telegram')
    await expect(done).toBeFocused()
    const again = context.waitForEvent('page')
    await done.getByRole('button', { name: 'Открыть ещё раз' }).click()
    expect((await again).url()).toBe(url.href)

    await page.waitForLoadState('networkidle')
    expect(sent.filter((r) => /Айдана|для записи|api\/leads/.test(r))).toEqual([])
    expect(new URL(page.url()).search).toBe('')
  })

  test('Enter в поле делает то же и не меняет адрес', async ({ page, context }) => {
    await page.goto('/ru')
    await fill(page)
    const popup = context.waitForEvent('page')
    await page.locator('#nm').press('Enter')
    expect((await popup).url()).toMatch(/^https:\/\/t\.me\//)
    expect(new URL(page.url()).search).toBe('')
  })

  test('/api/leads ничего не принимает', async ({ request }) => {
    expect((await request.post('/api/leads', { data: {} })).status()).toBe(404)
  })
})

test.describe('форма с хранением (LEADS_STORE=on)', () => {
  test.use({ baseURL: E2E_ON_URL })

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

  test('рядом с отправкой кнопка «Написать в Telegram»: открывает чат и форму не трогает', async ({ page, context }) => {
    await context.route('https://t.me/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }))
    await page.goto('/ru')
    await fillForm(page)
    const button = page.locator('#form').getByRole('link', { name: 'Написать в Telegram' }).first()
    await expect(button).toBeVisible()
    const popup = context.waitForEvent('page')
    await button.click()
    expect(new URL((await popup).url()).host).toBe('t.me')
    await expect(page.locator('#nm')).toHaveValue('Айдана')
    const [send_, telegram] = await Promise.all([send(page).boundingBox(), button.boundingBox()])
    if (page.viewportSize()!.width > 1180) expect(telegram!.y).toBe(send_!.y)
    else expect(telegram!.y).toBeGreaterThan(send_!.y)
  })

  for (const [status, text] of [[500, 'Не получилось отправить'], [429, 'Слишком много заявок']] as const) {
    test(`ответ ${status}: текст ошибки, кнопка Telegram рядом, введённое на месте`, async ({ page }) => {
      await page.route('**/api/leads', (route) => route.fulfill({ status, contentType: 'application/json', body: '{"error":"server"}' }))
      await page.goto('/ru')
      await fillForm(page)
      await send(page).click()
      const fail = page.locator('[data-lead-fail]')
      await expect(fail).toContainText(text)
      await expect(page.locator('#form .acts a[data-order]')).toHaveAttribute('href', /^https:\/\/t\.me\/\w+\?text=%D0/)
      await expect(page.locator('#nm')).toHaveValue('Айдана')
      await expect(page.locator('#tx')).toHaveValue('Нужен бот для записи')
      await expect(page.locator('#ag')).toBeChecked()
      await expect(send(page)).toBeEnabled()
    })
  }

  test('политика и соглашение открываются в новых вкладках: форма не стирается', async ({ page, context }) => {
    await page.goto('/ru')
    await fillForm(page)
    for (const [i, path] of [[0, 'privacy'], [1, 'terms']] as const) {
      const tab = context.waitForEvent('page')
      await page.locator('#form .ok a').nth(i).click()
      await expect(await tab).toHaveURL(new RegExp(`/ru/${path}$`))
    }
    await expect(page.locator('#nm')).toHaveValue('Айдана')
    await expect(page.locator('#ag')).toBeChecked()
  })

  test('политика описывает хранение заявок', async ({ page }) => {
    await page.goto('/ru/privacy')
    await expect(page.locator('article')).toContainText('Заявка хранится в базе данных Neon')
    await expect(page.locator('article')).toContainText(/пишите в Telegram: @\w+/)
  })
})

test('ссылки «обо мне» и футера ведут на резюме и политику', async ({ page }) => {
  await page.goto('/ru')
  await expect(page.locator('#me').getByRole('link', { name: 'Резюме' })).toHaveAttribute('href', '/ru/resume')
  await expect(page.locator('#ask footer').getByRole('link', { name: 'Политика конфиденциальности' })).toHaveAttribute('href', '/ru/privacy')
  await expect(page.locator('#ask footer').getByRole('link', { name: 'Пользовательское соглашение' })).toHaveAttribute('href', '/ru/terms')
  await expect(page.locator('#ask footer').getByRole('button', { name: 'Настройки cookie' })).toBeVisible()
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
