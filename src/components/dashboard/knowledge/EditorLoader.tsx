'use client'

import dynamic from 'next/dynamic'

// Редактор (BlockNote + Mantine) грузится только здесь, только в браузере и только в кабинете: публичный бандл его не видит.
export const EditorLoader = dynamic(() => import('./Editor').then((m) => m.Editor), {
  ssr: false,
  loading: () => <div className="kb-editor" aria-busy="true" style={{ minHeight: 240 }} />,
})
