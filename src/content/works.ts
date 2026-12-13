import type { routing } from '@/i18n/routing'

// Работы для тизера на главной и портфолио. В 2b источник уйдёт в БД, сигнатура getWorks останется.
// Тексты работ живут здесь, а не в messages: они станут полями записи в БД.
export type Locale = (typeof routing.locales)[number]

export type Work = {
  id: string
  title: Record<Locale, string>
  type: 'web' | 'bot' | 'app' | 'panel'
  summary: Record<Locale, string>
  cover: string
  year: number
  stack: string[]
  link?: string
  showOnSite: boolean
}

type Base = [id: string, type: Work['type'], cover: string, stack: string[], ru: [string, string], en: [string, string]]

// Заглушки по направлениям из design/mockups/02-portfolio.html (плюс веб-панель), без выдуманных клиентов.
const BASE: Base[] = [
  ['w1', 'web', 'site-0', ['Next.js', 'React', 'CSS'],
    ['Лендинг услуги', 'Одна страница: что продаётся, цена, кнопка заявки. Быстро открывается на телефоне.'],
    ['Service landing page', 'One page: what is sold, the price, a request button. Opens fast on a phone.']],
  ['w2', 'bot', 'chat-0', ['Node.js', 'Bot API', 'Postgres'],
    ['Бот приёма заявок', 'Спрашивает по шагам, что нужно, и присылает готовую заявку владельцу.'],
    ['Request intake bot', 'Asks what is needed step by step and sends a ready request to the owner.']],
  ['w3', 'app', 'app-0', ['React', 'WebApp SDK'],
    ['Запись на приём', 'Выбор дня и времени внутри Telegram, подтверждение кнопкой внизу экрана.'],
    ['Appointment booking', 'Pick a day and time inside Telegram, confirm with the button at the bottom.']],
  ['w4', 'web', 'site-1', ['Next.js', 'MDX'],
    ['Сайт-визитка мастера', 'Коротко о себе, примеры работ и контакты. Один экран, без лишнего.'],
    ['A maker’s business card site', 'A short intro, sample work and contacts. One screen, nothing extra.']],
  ['w5', 'bot', 'chat-1', ['Node.js', 'Bot API', 'Cron'],
    ['Бот-напоминания', 'Напоминает клиентам о записи и даёт перенести её одним нажатием.'],
    ['Reminder bot', 'Reminds clients about a booking and lets them move it with one tap.']],
  ['w6', 'app', 'app-1', ['React', 'WebApp SDK', 'API'],
    ['Каталог с корзиной', 'Товары по категориям, корзина и оформление заказа в чате.'],
    ['Catalogue with a cart', 'Products by category, a cart and checkout in the chat.']],
  ['w7', 'web', 'site-2', ['Next.js', 'React'],
    ['Каталог и заявка в Telegram', 'Витрина без онлайн-оплаты: человек выбирает и пишет в Telegram.'],
    ['Catalogue and a Telegram request', 'A storefront without online payment: pick and message on Telegram.']],
  ['w8', 'bot', 'chat-2', ['Node.js', 'Bot API'],
    ['Бот с ответами на вопросы', 'Отвечает на частые вопросы и зовёт человека, когда не знает ответа.'],
    ['FAQ bot', 'Answers common questions and calls a person when it does not know.']],
  ['w9', 'app', 'app-2', ['React', 'WebApp SDK', 'Postgres'],
    ['Личный кабинет', 'История заказов и статус заявки в приложении внутри Telegram.'],
    ['Client account', 'Order history and request status in an app inside Telegram.']],
  ['w10', 'panel', 'panel-0', ['Next.js', 'Postgres', 'Bot API'],
    ['Панель заявок', 'Заявки с сайта и из бота в одном списке: статус, ответ клиенту, выгрузка.'],
    ['Request dashboard', 'Requests from the site and the bot in one list: status, a reply to the client, export.']],
]

export const WORKS: Work[] = BASE.map(([id, type, cover, stack, ru, en]) => ({
  id, type, cover, stack, year: 2026, showOnSite: true,
  title: { ru: ru[0], en: en[0] },
  summary: { ru: ru[1], en: en[1] },
}))

// locale пока не фильтрует (тексты есть на всех языках); параметр нужен будущей реализации на БД.
export function getWorks(locale: Locale, source: Work[] = WORKS): Work[] {
  void locale
  return source.filter((w) => w.showOnSite)
}
