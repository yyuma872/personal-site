'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

type Message = [from: 'i' | 'o', text: string]
type Node = { say: string; answers: [label: string, to: string][] }

// Живой блок «бот приёма заявок»: ответы по кнопкам, всё на месте, без сервера.
export function BotDemo() {
  const t = useTranslations('home.works.bot')
  const tree = t.raw('tree') as Record<string, Node>
  // first — номер первого видимого сообщения: по нему ключи, чтобы анимация появления не повторялась при обрезке.
  const [{ log, first }, setChat] = useState(() => ({ log: [...(t.raw('history') as Message[]), ['i', tree.s.say] as Message], first: 0 }))
  const [node, setNode] = useState<string | null>('s')
  const box = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    if (box.current) box.current.scrollTop = 1e5
  }, [log])
  useEffect(() => () => clearTimeout(timer.current), [])

  const say = (message: Message) =>
    setChat((chat) => {
      const all = [...chat.log, message]
      const extra = Math.max(0, all.length - 9)
      return { log: all.slice(extra), first: chat.first + extra }
    })
  const answer = (label: string, to: string) => {
    say(['o', label])
    setNode(null)
    const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 520
    timer.current = setTimeout(() => {
      say(['i', tree[to].say])
      setNode(to)
    }, delay)
  }

  return (
    <div className="chat">
      <h3>{t('title')}</h3>
      <p style={{ fontSize: 15, opacity: 0.85 }}>{t('hint')}</p>
      <div className="log" ref={box} aria-live="polite">
        {log.map(([from, text], i) => (
          <div key={first + i} className={`m ${from}`}>
            {text}
          </div>
        ))}
      </div>
      <div className="opts">
        {node &&
          tree[node].answers.map(([label, to]) => (
            <button key={`${node}-${to}`} type="button" onClick={() => answer(label, to)}>
              {label}
            </button>
          ))}
      </div>
    </div>
  )
}
