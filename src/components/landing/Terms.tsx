'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

const ID = 'terms-dialog'

// Пользовательское соглашение: окно поверх страницы, чтобы не терять заполненную форму.
export function TermsButton({ children }: { children: ReactNode }) {
  return (
    <button type="button" className="lnk" aria-haspopup="dialog" onClick={() => (document.getElementById(ID) as HTMLDialogElement).showModal()}>
      {children}
    </button>
  )
}

export function TermsDialog() {
  const t = useTranslations('home.footer')
  return (
    <dialog id={ID} aria-labelledby="terms-title">
      <h3 id="terms-title">{t('terms')}</h3>
      <p>{t('termsText')}</p>
      <form method="dialog">
        <button className="lbtn">{t('close')}</button>
      </form>
    </dialog>
  )
}
