'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useTranslations } from 'next-intl'
import { EASE_OUT } from '@/components/shell/motion'
import { WorkCover } from './WorkCover'
import { WorkFilter } from './WorkFilter'
import { WorkStory } from './WorkStory'
import { MSG_KEY, filtersFor, idFromHash, typeFromHash, type ShownWork, type TypeFilter } from './types'

// Ширина плитки в колонках по номеру в видимом списке: 7+5, 4+4+4, 5+7, 4+4+4. Соседние ряды разные.
const SPANS = [7, 5, 4, 4, 4, 5, 7, 4, 4, 4]
const sizeOf = (n: number) => (n >= 7 ? 'l' : n >= 5 ? 'm' : 's')

function Tile({ work, n, onOpen }: { work: ShownWork; n: number; onOpen: (id: string) => void }) {
  const t = useTranslations('portfolio')
  const span = SPANS[n % SPANS.length]
  return (
    <motion.a
      data-project=""
      data-id={work.id}
      data-type={work.type}
      data-size={sizeOf(span)}
      className="tile"
      href={`#${work.id}`}
      style={{ gridColumn: `span ${span}` }}
      aria-label={`${work.title}. ${t('open')}`}
      onClick={(e) => {
        e.preventDefault()
        onOpen(work.id)
      }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
      transition={{ duration: 0.3, ease: EASE_OUT }}
    >
      <WorkCover id={work.id} kind={work.cover} />
      <div className="tile-meta">
        <div className="tile-top">
          <span className="label">{t(`typeOne.${MSG_KEY[work.type]}`)}</span>
          <span className="label">{work.year}</span>
        </div>
        <h3 className="tile-title">{work.title}</h3>
        <p className="tile-sum">{work.summary}</p>
        <p className="tile-stack">{work.stack.join(' · ')}</p>
      </div>
    </motion.a>
  )
}

// Фильтр, сетка и история. Тип берётся из хэша (#web, #bot, #app), история — из #wN. Страница открывается с ними сразу.
export function WorksGrid({ works }: { works: ShownWork[] }) {
  const [type, setType] = useState<TypeFilter>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const last = useRef<string | null>(null)
  const shown = type === 'all' ? works : works.filter((w) => w.type === type)
  const open = works.find((w) => w.id === openId)
  const filters = useMemo(() => filtersFor(works.map((w) => w.type)), [works])

  useEffect(() => {
    const apply = () => {
      const tp = typeFromHash(location.hash)
      if (tp) setType(tp)
      const id = idFromHash(location.hash, works)
      if (id) {
        last.current = id
        setOpenId(id)
      }
    }
    // Хэш читается после монтирования: сервер его не знает, первый кадр совпадает с серверным.
    const raf = requestAnimationFrame(apply)
    window.addEventListener('hashchange', apply)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('hashchange', apply)
    }
  }, [works])

  const openStory = useCallback((id: string) => {
    last.current = id
    setOpenId(id)
  }, [])
  const closeStory = useCallback(() => {
    setOpenId(null)
    // Хэш #wN убирается, иначе перезагрузка снова откроет историю.
    if (idFromHash(location.hash, works)) history.replaceState(null, '', location.pathname + location.search)
    const id = last.current
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-project][data-id="${id}"]`)?.focus({ preventScroll: true }))
  }, [works])

  return (
    <MotionConfig reducedMotion="user">
      <WorkFilter filters={filters} value={type} count={shown.length} onChange={setType} />
      <div className="pf-grid" data-grid="">
        <AnimatePresence mode="popLayout" initial={false}>
          {shown.map((w, n) => (
            <Tile key={w.id} work={w} n={n} onOpen={openStory} />
          ))}
        </AnimatePresence>
      </div>
      <AnimatePresence>{open && <WorkStory key="story" work={open} onClose={closeStory} />}</AnimatePresence>
    </MotionConfig>
  )
}
