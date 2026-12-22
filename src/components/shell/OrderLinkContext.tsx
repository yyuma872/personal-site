'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { OrderLink } from '@/lib/site-settings'

// Ссылка заказа из настроек кабинета: читает layout на сервере, кнопки берут из контекста. null — по умолчанию.
const OrderLinkContext = createContext<OrderLink | null>(null)

export const useOrderLink = () => useContext(OrderLinkContext)

export function OrderLinkProvider({ link, children }: { link: OrderLink | null; children: ReactNode }) {
  return <OrderLinkContext value={link}>{children}</OrderLinkContext>
}
