'use client'

import { useTranslations } from 'next-intl'
import { tgUsername } from '@/config/site'
import { buildOrderLink, trackOrderClick } from '@/lib/order-link'

type Props = { label?: string; small?: boolean; className?: string }

// Кнопка заказа: ссылка в Telegram с готовым текстом на языке страницы.
export function OrderButton({ label, small = false, className }: Props) {
  const t = useTranslations('common')
  const cls = ['btn btn-primary', small && 'btn-sm', className].filter(Boolean).join(' ')
  return (
    <a data-order="" className={cls} href={buildOrderLink(tgUsername, t('orderText'))} target="_blank" rel="noopener" onClick={trackOrderClick}>
      {label ?? t('order')}
    </a>
  )
}
