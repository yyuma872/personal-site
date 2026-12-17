'use client'

import { useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { useTranslations } from 'next-intl'
import { OrderButton } from '@/components/shell/OrderButton'
import { EASE_OUT } from '@/components/shell/motion'
import { WorkCover } from './WorkCover'
import { MSG_KEY, type ShownWork } from './types'

const FOCUSABLE = 'a[href], button:not([disabled])'

// onClose должен быть стабильным (useCallback), иначе эффект перезапустится и фокус сбросится.
// История работы на весь экран: role=dialog, фокус в ней заперт, Escape закрывает. Обложка раскрывается из плитки по layoutId.
export function WorkStory({ work, onClose }: { work: ShownWork; onClose: () => void }) {
  const t = useTranslations('portfolio')
  const ref = useRef<HTMLDivElement>(null)
  const key = MSG_KEY[work.type]
  const [task, solution] = t.raw(`story.${key}`) as [string, string]

  useEffect(() => {
    const el = ref.current
    el?.querySelector<HTMLElement>('button')?.focus()
    const root = document.documentElement
    root.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key !== 'Tab' || !el) return
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const first = items[0]
      const last = items[items.length - 1]
      if (!el.contains(document.activeElement)) {
        e.preventDefault()
        first.focus()
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      root.style.overflow = ''
    }
  }, [onClose])

  return (
    <motion.div
      ref={ref}
      data-project-open=""
      role="dialog"
      aria-modal="true"
      aria-label={work.title}
      className="story"
      layoutRoot
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT }}
    >
      <button className="icon-btn story-close" type="button" aria-label={t('close')} onClick={onClose}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d="M3 3l12 12M15 3L3 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <WorkCover id={work.id} kind={work.cover} radius={0} className="story-cover" data-cover="" />
      <div className="wrap doc-grid story-body">
        <div className="head">
          <span className="label">
            {t(`typeOne.${key}`)} · {work.year}
          </span>
          <h2>{work.title}</h2>
          <p className="sum">{work.summary}</p>
        </div>
        <dl className="pf-facts">
          <div>
            <dt>{t('type')}</dt>
            <dd>{t(`typeOne.${key}`)}</dd>
          </div>
          <div>
            <dt>{t('year')}</dt>
            <dd>{work.year}</dd>
          </div>
          <div>
            <dt>{t('stack')}</dt>
            <dd>{work.stack.join(' · ')}</dd>
          </div>
          <div>
            <dt>{t('link')}</dt>
            <dd>
              {work.link ? (
                <a className="link" href={work.link}>
                  {work.link}
                </a>
              ) : (
                t('noLink')
              )}
            </dd>
          </div>
        </dl>
        <div className="story-text">
          <div>
            <h3>{t('task')}</h3>
            <p>{task}</p>
          </div>
          <div>
            <h3>{t('solution')}</h3>
            <p>{solution}</p>
          </div>
          <p className="small">{t('note')}</p>
        </div>
        <div className="story-act">
          <OrderButton />
        </div>
      </div>
    </motion.div>
  )
}
