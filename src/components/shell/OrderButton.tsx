'use client'

import { useTranslations } from 'next-intl'
import { tgUsername } from '@/config/site'
import { trackOrderClick } from '@/lib/order-link'
import { orderHref } from '@/lib/site-settings'
import { useOrderLink } from './OrderLinkContext'

type Props = { label?: string; small?: boolean; className?: string }

// Кнопка заказа: ссылка из настроек кабинета. Для Telegram подставляется текст на языке страницы.
export function OrderButton({ label, small = false, className }: Props) {
  const t = useTranslations('common')
  const link = useOrderLink()
  const cls = ['btn btn-primary', small && 'btn-sm', className].filter(Boolean).join(' ')
  let text = label ?? t('order')
  // Своя форма: подписи «в Telegram» заменяются нейтральной, скобки меню сохраняются.
  if (link?.kind === 'url') text = label?.startsWith('[') ? `[${t('order')}]` : t('order')
  return (
    <a data-order="" className={cls} href={orderHref(link, t('orderText'), tgUsername)} target="_blank" rel="noopener" onClick={trackOrderClick}>
      {text}
    </a>
  )
}
