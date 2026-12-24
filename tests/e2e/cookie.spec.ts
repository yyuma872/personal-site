import { expect, test } from '@playwright/test'

// Окно о cookie: статистики нет, одна кнопка; закрытие запоминается, «Настройки cookie» открывает снова.
test.use({ storageState: { cookies: [], origins: [] } })

test('окно закрывается кнопкой, не возвращается и открывается из подвала', async ({ page, context }) => {
  await page.goto('/ru/resume')
  const window_ = page.getByRole('region', { name: 'Файлы cookie' })
  await expect(window_).toContainText('Статистики и рекламы здесь нет')
  await expect(window_.getByRole('button')).toHaveText(['Понятно'])
  await window_.getByRole('button', { name: 'Понятно' }).click()
  await expect(window_).toBeHidden()
  await page.reload()
  await expect(page.locator('.pub')).toHaveAttribute('data-live', 'on')
  await expect(window_).toBeHidden()
  await page.getByRole('button', { name: 'Настройки cookie' }).click()
  await expect(window_).toBeVisible()
  expect(await context.cookies()).toEqual([])
})

test('390: окно не накрывает нижнюю капсулу', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/ru/portfolio')
  const box = (await page.locator('#ck').boundingBox())!
  const dock = (await page.locator('#dock .bar').boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(dock.y)
})
