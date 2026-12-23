import { sign } from '@tma.js/init-data-node'
import type { Page } from '@playwright/test'
import { E2E_TG_OWNER_ID, E2E_TG_TOKEN } from './env'

// Мок window.Telegram.WebApp для /tma. initData подписана тестовым токеном бота (так же, как это делает Telegram).
export const DARK = { bg_color: '#000000', secondary_bg_color: '#101011', section_bg_color: '#1c1c1d', text_color: '#ffffff', subtitle_text_color: '#98989e', hint_color: '#6e6e73', section_separator_color: '#2e2e30', button_color: '#3390ec', button_text_color: '#ffffff', accent_text_color: '#6ab3f3', link_color: '#6ab3f3', destructive_text_color: '#ff6961', bottom_bar_bg_color: '#111112' }
export const LIGHT = { bg_color: '#ffffff', secondary_bg_color: '#efeff4', section_bg_color: '#f2f2f5', text_color: '#000000', subtitle_text_color: '#6d6d72', hint_color: '#a0a0a5', section_separator_color: '#d9d9de', button_color: '#2481cc', button_text_color: '#ffffff', accent_text_color: '#2481cc', link_color: '#2481cc', destructive_text_color: '#c8221c', bottom_bar_bg_color: '#f7f7f8' }

export type TgState = { main: { text: string; visible: boolean; active: boolean; progress: boolean }; back: { visible: boolean }; ready: number; expand: number; swipes: boolean }
declare global {
  interface Window {
    __tg: TgState
    __tgClickMain: () => void
    __tgClickBack: () => void
    __tgTheme: (params: Record<string, string>, scheme: 'dark' | 'light') => void
  }
}

export const initDataFor = (userId: number) => sign({ user: { id: userId, first_name: 'Владелец' } }, E2E_TG_TOKEN, new Date())

type Opts = { scheme?: 'dark' | 'light'; userId?: number }

export async function installTma(page: Page, { scheme = 'dark', userId = E2E_TG_OWNER_ID }: Opts = {}) {
  // Скрипт SDK с telegram.org не нужен: его роль играет мок.
  await page.route('https://telegram.org/js/**', (r) => r.fulfill({ contentType: 'application/javascript', body: '' }))
  await page.addInitScript(
    ({ initData, themeParams, colorScheme }) => {
      const state = { main: { text: '', visible: false, active: true, progress: false }, back: { visible: false }, ready: 0, expand: 0, swipes: true }
      const main = new Set<() => void>()
      const back = new Set<() => void>()
      const events: Record<string, Set<() => void>> = {}
      const app: Record<string, unknown> = { initData, themeParams, colorScheme }
      // Нарисованная кнопка нужна только скриншотам: настоящую рисует клиент Telegram.
      const paint = () => {
        let bar = document.getElementById('mock-main')
        if (!bar) {
          bar = document.createElement('div')
          bar.id = 'mock-main'
          bar.setAttribute('aria-hidden', 'true')
          document.body.appendChild(bar)
        }
        const p = app.themeParams as Record<string, string>
        bar.style.cssText = `position:fixed;left:0;right:0;bottom:0;z-index:50;height:74px;padding:11px 16px;box-sizing:border-box;background:${p.bottom_bar_bg_color ?? p.bg_color};display:${state.main.visible ? 'block' : 'none'}`
        bar.innerHTML = `<div style="height:52px;border-radius:14px;display:grid;place-items:center;font:600 17px system-ui;background:${state.main.active ? p.button_color : 'color-mix(in srgb,' + p.text_color + ' 8%,' + (p.bottom_bar_bg_color ?? p.bg_color) + ')'};color:${state.main.active ? p.button_text_color : 'color-mix(in srgb,' + p.text_color + ' 60%,' + (p.bottom_bar_bg_color ?? p.bg_color) + ')'}">${state.main.progress ? '…' : state.main.text}</div>`
        document.documentElement.style.setProperty('--tg-viewport-stable-height', state.main.visible ? `${innerHeight - 74}px` : `${innerHeight}px`)
      }
      app.MainButton = {
        setText: (t: string) => ((state.main.text = t), paint()),
        show: () => ((state.main.visible = true), paint()),
        hide: () => ((state.main.visible = false), paint()),
        enable: () => ((state.main.active = true), paint()),
        disable: () => ((state.main.active = false), paint()),
        showProgress: () => ((state.main.progress = true), (state.main.active = false), paint()),
        hideProgress: () => ((state.main.progress = false), paint()),
        onClick: (cb: () => void) => void main.add(cb),
        offClick: (cb: () => void) => void main.delete(cb),
      }
      app.BackButton = {
        show: () => (state.back.visible = true),
        hide: () => (state.back.visible = false),
        onClick: (cb: () => void) => void back.add(cb),
        offClick: (cb: () => void) => void back.delete(cb),
      }
      app.isVersionAtLeast = () => true
      app.disableVerticalSwipes = () => (state.swipes = false)
      app.enableVerticalSwipes = () => (state.swipes = true)
      app.ready = () => state.ready++
      app.expand = () => state.expand++
      app.onEvent = (e: string, cb: () => void) => void (events[e] ??= new Set()).add(cb)
      app.offEvent = (e: string, cb: () => void) => void events[e]?.delete(cb)
      window.__tg = state
      // Как настоящая кнопка: нажатие доходит до обработчиков, только когда она видна и активна.
      window.__tgClickMain = () => {
        if (state.main.visible && state.main.active) [...main].forEach((f) => f())
      }
      window.__tgClickBack = () => {
        if (state.back.visible) [...back].forEach((f) => f())
      }
      window.__tgTheme = (params, scheme) => {
        app.themeParams = params
        app.colorScheme = scheme
        events.themeChanged?.forEach((f) => f())
        paint()
      }
      ;(window as unknown as { Telegram: unknown }).Telegram = { WebApp: app }
    },
    { initData: initDataFor(userId), themeParams: scheme === 'dark' ? DARK : LIGHT, colorScheme: scheme },
  )
}
