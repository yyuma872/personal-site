import { Suspense, type ReactNode } from 'react'
import type { Metadata } from 'next'
import { SignOutButton } from '@/components/dashboard/SignOutButton'
import { EmailChangeForm } from '@/components/dashboard/settings/EmailChangeForm'
import { FaviconForm } from '@/components/dashboard/settings/FaviconForm'
import { OrderLinkForm } from '@/components/dashboard/settings/OrderLinkForm'
import { SessionList } from '@/components/dashboard/settings/SessionList'
import { ServerState } from '@/components/dashboard/settings/ServerState'
import { ThemeSwitchView } from '@/components/theme/ThemeSwitch'
import { tgUsername } from '@/config/site'
import { FAVICON_KEY, ORDER_LINK_KEY, readFavicon, readOrderLink } from '@/lib/site-settings'
import { getPendingEmail } from '@/server/email-change'
import { requireOwnerPage } from '@/server/guard'
import { currentMailMode } from '@/server/mail'
import { listSessions } from '@/server/sessions'
import { readSetting } from '@/server/site-settings'

export const metadata: Metadata = { title: 'Настройки' }

const THEME_LABELS = { theme: 'Оформление', themeSystem: 'Системная', themeDark: 'Тёмная', themeLight: 'Светлая' }

function Section({ id, title, lead, children }: { id: string; title: string; lead: string; children: ReactNode }) {
  return (
    <section className="set-sec" aria-labelledby={`set-${id}`}>
      <header className="set-head">
        <h2 id={`set-${id}`}>{title}</h2>
        <p className="small">{lead}</p>
      </header>
      <div className="set-body">{children}</div>
    </section>
  )
}

export default async function SettingsPage() {
  const session = await requireOwnerPage()
  // Мимо кэша: в кабинете всегда то, что сейчас в базе.
  const [orderLink, favicon, sessions] = await Promise.all([readSetting(ORDER_LINK_KEY), readSetting(FAVICON_KEY), listSessions()])
  const mail = currentMailMode() !== 'off'
  return (
    <>
      <header className="page-head">
        <div>
          <p className="label">Кабинет</p>
          <h1 className="page-title">
            Настройки <em className="hl">кабинета</em>
          </h1>
        </div>
      </header>
      <div className="set">
        <Section id="site" title="Сайт" lead="Куда ведёт заказ и что видно на вкладке браузера.">
          <OrderLinkForm initial={readOrderLink(orderLink)} fallback={tgUsername} />
          <FaviconForm initial={readFavicon(favicon)} />
        </Section>
        <Section id="state" title="Состояние" lead="Проверка в момент открытия страницы.">
          <div className="set-block" data-server-state="">
            <Suspense fallback={<p className="small">Проверяем…</p>}>
              <ServerState />
            </Suspense>
          </div>
        </Section>
        <Section id="account" title="Аккаунт" lead="Вход в кабинет.">
          <div className="set-block set-account">
            <p>
              <span className="f-label">Почта</span>
              <span className="set-value" data-account-email="">{session.user.email}</span>
            </p>
            <SignOutButton />
          </div>
          <SessionList initial={sessions} />
          {mail ? (
            <EmailChangeForm pending={await getPendingEmail(session.user.id)} />
          ) : (
            <div className="set-block" data-email-change="">
              <h3 className="set-title">Смена почты</h3>
              <p className="small">
                Выключена: на сервере не настроена отправка писем. Задайте <code>SMTP_URL</code> и <code>MAIL_FROM</code> (docs/project/env.md).
              </p>
            </div>
          )}
        </Section>
        <Section id="look" title="Оформление" lead="Тема запоминается в этом браузере.">
          <div className="set-block">
            <ThemeSwitchView labels={THEME_LABELS} />
          </div>
        </Section>
      </div>
    </>
  )
}
