'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform, type MotionValue } from 'motion/react'

// Фразы «Обо мне» проявляются по мере чтения: только прозрачность, 0.22 → 1 по очереди.
// При prefers-reduced-motion CSS держит их непрозрачными (home.css).
function Phrase({ progress, i, n, children }: { progress: MotionValue<number>; i: number; n: number; children: string }) {
  const opacity = useTransform(progress, [i / n, (i + 0.75) / n], [0.22, 1])
  return (
    <motion.p className="phrase" style={{ opacity }}>
      <span className="n" aria-hidden="true">[0{i + 1}]</span>
      <span className="t">{children}</span>
    </motion.p>
  )
}

export function Phrases({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.55'] })
  return (
    <div className="phrases" ref={ref}>
      {lines.map((line, i) => (
        <Phrase key={i} progress={scrollYProgress} i={i} n={lines.length}>{line}</Phrase>
      ))}
    </div>
  )
}
