import { expect, test, type Page } from '@playwright/test'

// Сводная проверка качества: каждый публичный маршрут × ru/en × тёмная/светлая тема системы.
// Сайт при любой теме системы тёмный.
// Два вьюпорта (1440 и 390) дают проекты из playwright.config.ts.

const ROUTES = ['', '/portfolio', '/portfolio/w2', '/resume', '/privacy', '/terms', '/nope-404'] as const
const LOCALES = ['ru', 'en'] as const
const THEMES = ['dark', 'light'] as const

// Разрешённые сообщения консоли. Каждое с объяснением; всё остальное (error и warning) роняет тест.
const ALLOWED: { re: RegExp; only404?: boolean; why: string }[] = [
  {
    re: /^Failed to load resource: the server responded with a status of 404/,
    only404: true,
    why: 'на маршруте 404 браузер сам пишет в консоль про код ответа документа; это и есть проверяемое поведение',
  },
  {
    re: /^The resource https?:\/\/[^ ]+\/_next\/static\/chunks\/[\w-]+\.css was preloaded using link preload but not used within a few seconds/,
    why: 'Next при prefetch ссылки (капсула меню, «Резюме», «Все работы») подгружает CSS целевой страницы через preload, чтобы переход был мгновенным; на текущей странице этот CSS не нужен. Футер отключает prefetch, а у навигации он оставлен намеренно',
  },
  {
    re: /^\[\.WebGL-[0-9a-fx]+\]GL Driver Message \(OpenGL, Performance, [^)]*\): GPU stall due to ReadPixels/,
    why: 'headless Chromium без GPU рисует WebGL через SwiftShader и при композиции canvas читает кадр обратно; код сайта readPixels не вызывает, на реальной видеокарте сообщения нет',
  },
]

function watchConsole(page: Page, is404: boolean) {
  const problems: string[] = []
  const allowed = (text: string) => ALLOWED.some((a) => a.re.test(text) && (!a.only404 || is404))
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !allowed(m.text())) problems.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
  page.on('response', (r) => {
    const isDoc = r.request().resourceType() === 'document'
    if (r.status() >= 400 && !(is404 && isDoc && r.status() === 404)) problems.push(`${r.status()} ${r.url()}`)
  })
  return problems
}

// Страница успокоилась: шрифты загружены, анимации появления закончились (бесконечные не ждём).
async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(
    () => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity),
    null,
    { timeout: 10_000 },
  )
  await page.waitForTimeout(300)
}

// Контраст основного текста: цвет текста против фактического фона (полупрозрачные слои смешиваются до непрозрачного).
function lowContrast(page: Page) {
  return page.evaluate(() => {
    type C = [number, number, number, number]
    const parse = (s: string): C | null => {
      const m = s.match(/rgba?\(([^)]+)\)/)
      if (!m) return null
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
      return [p[0], p[1], p[2], p[3] ?? 1]
    }
    const over = (top: C, under: C): C => {
      const a = top[3]
      return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]
    }
    const lum = (c: C) => {
      const ch = c.slice(0, 3).map((v) => {
        const s = v / 255
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
    }
    const ratio = (a: C, b: C) => {
      const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
      return (x + 0.05) / (y + 0.05)
    }
    const background = (el: Element): C => {
      const layers: C[] = []
      for (let n: Element | null = el; n; n = n.parentElement) {
        const c = parse(getComputedStyle(n).backgroundColor)
        if (c && c[3] > 0) {
          layers.push(c)
          if (c[3] >= 1) break
        }
      }
      let bg: C = [255, 255, 255, 1]
      for (const l of layers.reverse()) bg = over(l, bg)
      return bg
    }
    const hasText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect()
      return r.width > 2 && r.height > 2 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('[aria-hidden="true"], .sr-only')
    }
    const bad: string[] = []
    let checked = 0
    for (const el of document.querySelectorAll('main p, main li, main dd, main dt, main h1, main h2, main h3, main a, footer span, footer a')) {
      if (!hasText(el) || !visible(el)) continue
      const bg = background(el)
      const fg = parse(getComputedStyle(el).color)
      if (!fg) continue
      checked++
      const r = ratio(over(fg, bg), bg)
      if (r < 4.5) bad.push(`${el.tagName.toLowerCase()}.${el.className} «${el.textContent!.trim().slice(0, 30)}» ${r.toFixed(2)}`)
    }
    return { checked, bad }
  })
}

// На публичной части нет лайма ни в одном вычисленном цвете видимых элементов: палитра чёрный, белый и синий.
function brightLime(page: Page) {
  return page.evaluate(() => {
    const LIME = /rgba?\(200,\s*255,\s*46\b/
    const PROPS = ['color', 'background-color', 'background-image', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'text-decoration-color', 'box-shadow', 'text-shadow', 'fill', 'stroke', 'caret-color']
    const hits: string[] = []
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) continue
      if (!el.checkVisibility({ visibilityProperty: true })) continue
      for (const pseudo of [null, '::before', '::after']) {
        const cs = getComputedStyle(el, pseudo)
        if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue
        for (const p of PROPS) {
          if (LIME.test(cs.getPropertyValue(p))) hits.push(`${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}${pseudo ?? ''} ${p}`)
        }
      }
    }
    return hits
  })
}

for (const locale of LOCALES) {
  for (const route of ROUTES) {
    for (const theme of THEMES) {
      const url = `/${locale}${route}`
      test(`качество ${url} · ${theme}`, async ({ page }) => {
        const is404 = route === '/nope-404'
        await page.emulateMedia({ colorScheme: theme })
        const problems = watchConsole(page, is404)
        const res = await page.goto(url)
        expect(res?.status()).toBe(is404 ? 404 : 200)
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await expect(page.locator('h1:visible').first()).toBeVisible()
        await settle(page)

        const { scrollWidth, innerWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }))
        expect(scrollWidth, 'горизонтальный скролл').toBeLessThanOrEqual(innerWidth)

        const contrast = await lowContrast(page)
        expect(contrast.checked, 'проверено элементов с текстом').toBeGreaterThan(2)
        expect(contrast.bad, 'контраст основного текста ниже 4.5:1').toEqual([])
        expect(await brightLime(page), '#C8FF2E на публичной части').toEqual([])

        // Chrome пишет «preloaded … but not used» через ~3 с после load: ждём, чтобы предупреждение успело появиться.
        await page.waitForTimeout(3500)
        expect(problems, 'консоль').toEqual([])
      })
    }
  }
}
