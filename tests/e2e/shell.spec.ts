import { expect, test } from '@playwright/test'

const MENU_BTN = 'nav[data-menu-capsule] button[aria-controls]'

test.describe('капсула и меню', () => {
  test('Enter открывает меню, Escape закрывает и возвращает фокус', async ({ page }) => {
    await page.goto('/ru')
    const btn = page.locator(MENU_BTN)
    await expect(btn).toHaveAttribute('aria-expanded', 'false')
    await expect(btn).toHaveAttribute('aria-controls', 'site-menu')
    await btn.focus()
    await page.keyboard.press('Enter')

    const dialog = page.getByRole('dialog', { name: 'Меню' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAttribute('id', 'site-menu')
    await expect(dialog.getByRole('button', { name: 'Закрыть меню' })).toHaveAttribute('aria-expanded', 'true')
    // Фокус внутри меню.
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('#site-menu'))).toBe(true)

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.locator(MENU_BTN)).toBeFocused()
  })

  test('Tab и Shift+Tab не уводят фокус из открытого меню', async ({ page }) => {
    await page.goto('/ru')
    await page.locator(MENU_BTN).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    for (const key of [...Array(14).fill('Tab'), ...Array(14).fill('Shift+Tab')]) {
      await page.keyboard.press(key)
      expect(await page.evaluate(() => !!document.activeElement?.closest('#site-menu'))).toBe(true)
    }
  })

  test('в меню [Главная] [Портфолио] [Резюме], RU/EN и тема', async ({ page }) => {
    await page.goto('/ru')
    const cap = page.locator('nav[data-menu-capsule]')
    await expect(cap.locator('a[data-order]')).toHaveText('[Заказать]')
    await expect(page.locator(MENU_BTN)).toHaveText('[Меню]')
    expect(await page.locator(MENU_BTN).evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/JetBrains Mono/)

    await page.locator(MENU_BTN).click()
    const links = page.locator('[role=dialog] .sheet-nav a')
    await expect(links).toHaveCount(3)
    await expect(links.locator('.t')).toHaveText(['[Главная]', '[Портфолио]', '[Резюме]'])
    expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(['/ru', '/ru/portfolio', '/ru/resume'])
    await expect(links.first()).toHaveAttribute('aria-current', 'page')
    await expect(page.locator('[role=dialog] [data-lang-switch] button')).toHaveText(['RU', 'EN'])
    await expect(page.locator('[role=dialog] [data-theme-switch]')).toBeVisible()
    await expect(page.locator('[role=dialog] a[data-order]')).toHaveText('Заказать в Telegram')
  })

  test('RU/EN меняет язык и сохраняет путь, cookie локали нет', async ({ page, context }) => {
    await page.goto('/ru')
    await page.locator('footer [data-lang-switch] button', { hasText: 'EN' }).click()
    await expect(page).toHaveURL(/\/en$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('nav[data-menu-capsule] a[data-order]')).toHaveText('[Order]')
    await expect(page.locator('footer [data-lang-switch] button', { hasText: 'EN' })).toHaveAttribute('aria-pressed', 'true')
    expect((await context.cookies()).map((c) => c.name)).not.toContain('NEXT_LOCALE')
  })

  test('ссылка заказа ведёт в Telegram с текстом на языке страницы', async ({ page }) => {
    await page.goto('/ru')
    const ru = await page.locator('nav[data-menu-capsule] a[data-order]').getAttribute('href')
    expect(ru).toMatch(/^https:\/\/t\.me\/[\w]+\?text=%D0/)
    await page.goto('/en')
    const en = await page.locator('nav[data-menu-capsule] a[data-order]').getAttribute('href')
    expect(en).toMatch(/^https:\/\/t\.me\/[\w]+\?text=Hi!/)
  })

  test('футер: копирайт, ссылка на политику, RU/EN', async ({ page }) => {
    await page.goto('/ru')
    const footer = page.locator('footer.site-footer')
    await expect(footer).toContainText('© 2026')
    await expect(footer.getByRole('link', { name: 'Политика конфиденциальности' })).toHaveAttribute('href', '/ru/privacy')
    await expect(footer.locator('[data-lang-switch]')).toBeVisible()
  })
})

// Капсула на телефоне не перекрывает кнопку заказа: низ CTA проходит нижние 140px экрана шагами по 4px.
test('390: капсула уступает кнопке заказа в нижних 88px', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-390', 'только телефон')
  await page.goto('/ru')
  const layer = page.locator('.menu-layer')
  await expect(layer).toHaveCSS('visibility', 'visible')
  await page.locator('[data-section=cta] a[data-order]').scrollIntoViewIfNeeded()

  // Состояние, а не таймаут: после прокрутки ждём, пока хук поставит или снимет data-tucked (rAF + рендер React),
  // затем пока завершатся CSS-переходы слоя (opacity, translate, visibility). Под нагрузкой они идут дольше любого фиксированного ожидания.
  const settle = async (tucked: boolean) => {
    if (tucked) await expect(layer).toHaveAttribute('data-tucked', '')
    else await expect(layer).not.toHaveAttribute('data-tucked', '')
    await layer.evaluate(async (el) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      await Promise.all(el.getAnimations().map((a) => a.finished.catch(() => undefined)))
    })
  }

  let sawTucked = false
  for (let off = 0; off <= 140; off += 4) {
    // Ждёт ли капсула уступить: низ CTA заходит в нижние 88px экрана (граница из capsule-tuck.ts).
    const inZone = await page.evaluate((off) => {
      const r = document.querySelector('[data-section=cta] a[data-order]')!.getBoundingClientRect()
      window.scrollBy(0, r.bottom - (window.innerHeight - off))
      const a = document.querySelector('[data-section=cta] a[data-order]')!.getBoundingClientRect()
      return a.bottom > window.innerHeight - 88 && a.top < window.innerHeight
    }, off)
    await settle(inZone)
    const hit = await page.evaluate(() => {
      const a = document.querySelector('[data-section=cta] a[data-order]')!.getBoundingClientRect()
      const nav = document.querySelector('nav[data-menu-capsule]')!
      const cs = getComputedStyle(nav.closest('.menu-layer')!)
      if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return 0
      const c = nav.getBoundingClientRect()
      return Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top))
    })
    expect(hit, `низ CTA в ${off}px от низа экрана`).toBe(0)
    if (off === 40) sawTucked = inZone && (await layer.getAttribute('data-tucked')) === ''
  }
  expect(sawTucked, 'CTA в нижних 88px: капсула ушла').toBe(true)

  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(layer).not.toHaveAttribute('data-tucked', '')
  await expect(layer).toHaveCSS('visibility', 'visible')
})

test('1440: капсула сверху и не прячется у кнопки заказа', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-1440', 'только десктоп')
  await page.goto('/ru')
  const top = await page.locator('nav[data-menu-capsule]').evaluate((el) => el.getBoundingClientRect().top)
  expect(top).toBe(20)
  await page.locator('[data-section=cta] a[data-order]').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await expect(page.locator('.menu-layer')).not.toHaveAttribute('data-tucked', '')
})

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('меню открывается и закрывается без перетекания формы', async ({ page }) => {
    await page.goto('/ru')
    await page.locator(MENU_BTN).click()
    const dialog = page.getByRole('dialog', { name: 'Меню' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveCSS('opacity', '1')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.locator(MENU_BTN)).toBeFocused()
  })
})

test.describe('ссылка «Перейти к содержанию»', () => {
  for (const width of [1440, 390]) {
    test(`${width}: без фокуса невидима, после Tab показана вверху слева`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/ru')
      const skip = page.locator('a.skip')
      const hidden = await skip.boundingBox()
      // Нулевой видимый размер (visually hidden), а не только сдвиг за экран: сдвиг на телефоне терялся.
      expect(hidden === null || (hidden.width <= 1 && hidden.height <= 1)).toBe(true)
      await page.keyboard.press('Tab')
      await expect(skip).toBeFocused()
      const box = (await skip.boundingBox())!
      expect(box.width).toBeGreaterThan(80)
      expect(box.height).toBeGreaterThanOrEqual(40)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x).toBeLessThan(40)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y).toBeLessThan(40)
    })
  }
})
