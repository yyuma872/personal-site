'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { initDoc } from './engine/doc'
import { initLost } from './engine/lost'
import { initPortfolio } from './engine/portfolio'
import { initResume } from './engine/resume'
import { startStage, type Init } from './engine/stage'

const INIT: Record<string, Init | undefined> = { portfolio: initPortfolio, resume: initResume, doc: initDoc, lost: initLost }

// Корень внутренней страницы: разметка серверная, движение — в engine/.
export function Stage({ kind, children }: { kind: 'portfolio' | 'work' | 'resume' | 'doc' | 'lost'; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => startStage(ref.current!, INIT[kind]), [kind])
  return (
    <main id="main" className="pub" data-page={kind} ref={ref}>
      {children}
    </main>
  )
}
