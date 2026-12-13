'use client'

import { useEffect, useState } from 'react'

type Props = { titles: string[]; label: string }

const pad = (i: number) => String(i + 1).padStart(2, '0')

// Оглавление политики: слева липкий список с подсветкой текущего раздела, на узком экране раскрывающийся блок.
export function PrivacyToc({ titles, label }: Props) {
  const [cur, setCur] = useState(0)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const on = () => {
      let c = 0
      titles.forEach((_, i) => {
        if ((document.getElementById(`p-${i + 1}`)?.getBoundingClientRect().top ?? 1) <= 170) c = i
      })
      setCur(c)
    }
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [titles])

  const links = (onClick?: () => void) =>
    titles.map((h, i) => (
      <li key={i}>
        <a href={`#p-${i + 1}`} aria-current={cur === i ? 'true' : undefined} onClick={onClick}>
          <span className="n">{pad(i)}</span>
          {h}
        </a>
      </li>
    ))

  return (
    <>
      <nav className="toc" data-toc="" aria-label={label}>
        <ol>{links()}</ol>
      </nav>
      <details className="toc-m" data-toc-mobile="" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>{label}</summary>
        <nav aria-label={label}>
          <ol>{links(() => setOpen(false))}</ol>
        </nav>
      </details>
    </>
  )
}
