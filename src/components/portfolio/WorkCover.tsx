'use client'

import type { ComponentProps } from 'react'
import { motion } from 'motion/react'

const R = ({ x, y, w, h, c, rx = 6 }: { x: number; y: number; w: number; h: number; c: string; rx?: number }) => (
  <rect x={x} y={y} width={w} height={h} rx={rx} className={c} />
)
const Dot = ({ x, y, r, c }: { x: number; y: number; r: number; c: string }) => <circle cx={x} cy={y} r={r} className={c} />

const VB = { viewBox: '0 0 480 320', role: 'presentation', preserveAspectRatio: 'xMidYMid meet' } as const

// Обложки рисуются токенами темы: без чужих логотипов и клиентов. cover = «вид-вариант», например site-0.
function Art({ kind }: { kind: string }) {
  const [k, v] = kind.split('-')
  if (k === 'site') {
    return (
      <svg {...VB}>
        <R x={50} y={24} w={380} h={272} c="a-bg" rx={16} />
        <R x={50} y={24} w={380} h={272} c="a-edge" rx={16} />
        <R x={50} y={24} w={380} h={34} c="a-srf" rx={16} />
        <R x={50} y={44} w={380} h={14} c="a-srf" rx={0} />
        <Dot x={72} y={41} r={4.5} c="a-mut" />
        <Dot x={88} y={41} r={4.5} c="a-mut" />
        <Dot x={104} y={41} r={4.5} c="a-acc" />
        {v === '0' && (
          <>
            <R x={76} y={92} w={200} h={24} c="a-ink" rx={7} />
            <R x={76} y={126} w={132} h={24} c="a-acc" rx={7} />
            <R x={76} y={168} w={170} h={8} c="a-mut" rx={4} />
            <R x={76} y={184} w={140} h={8} c="a-mut" rx={4} />
            <R x={76} y={226} w={104} h={32} c="a-acc" rx={16} />
            <R x={300} y={84} w={104} h={176} c="a-hi" rx={12} />
            <Dot x={352} y={148} r={26} c="a-acc" />
            <R x={318} y={206} w={68} h={8} c="a-mut" rx={4} />
          </>
        )}
        {v === '1' && (
          <>
            <Dot x={240} y={108} r={32} c="a-hi" />
            <Dot x={240} y={108} r={14} c="a-acc" />
            <R x={160} y={156} w={160} h={20} c="a-ink" rx={7} />
            <R x={190} y={186} w={100} h={10} c="a-mut" rx={5} />
            {[76, 197, 318].map((x, i) => (
              <g key={x}>
                <R x={x} y={228} w={86} h={40} c="a-srf" rx={10} />
                <R x={x + 10} y={240} w={50} h={8} c={i === 2 ? 'a-acc' : 'a-mut'} rx={4} />
              </g>
            ))}
          </>
        )}
        {v === '2' && (
          <>
            <R x={76} y={80} w={140} h={18} c="a-ink" rx={6} />
            <R x={300} y={78} w={104} h={22} c="a-acc" rx={11} />
            {[0, 1, 2].map((i) => (
              <g key={i}>
                <R x={76 + i * 116} y={118} w={104} h={84} c="a-hi" rx={10} />
                <R x={76 + i * 116} y={212} w={70} h={8} c="a-ink" rx={4} />
                <R x={76 + i * 116} y={228} w={44} h={8} c={i === 1 ? 'a-acc' : 'a-mut'} rx={4} />
              </g>
            ))}
            <R x={76} y={252} w={328} h={22} c="a-srf" rx={11} />
          </>
        )}
      </svg>
    )
  }
  if (k === 'panel') {
    // Веб-панель: окно, боковое меню, список заявок со статусами и столбики за неделю.
    return (
      <svg {...VB}>
        <R x={30} y={24} w={420} h={272} c="a-bg" rx={16} />
        <R x={30} y={24} w={420} h={272} c="a-edge" rx={16} />
        <R x={30} y={24} w={104} h={272} c="a-srf" rx={16} />
        <R x={118} y={24} w={16} h={272} c="a-srf" rx={0} />
        <Dot x={56} y={52} r={10} c="a-acc" />
        {[0, 1, 2, 3].map((i) => (
          <R key={i} x={48} y={84 + i * 26} w={i === 0 ? 68 : 52} h={10} c={i === 0 ? 'a-ink' : 'a-mut'} rx={5} />
        ))}
        <R x={154} y={44} w={120} h={16} c="a-ink" rx={6} />
        <R x={356} y={40} w={74} h={24} c="a-acc" rx={12} />
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <R x={154} y={80 + i * 34} w={276} h={26} c={i === 1 ? 'a-hi' : 'a-srf'} rx={8} />
            <R x={166} y={89 + i * 34} w={90 - i * 8} h={8} c="a-mut" rx={4} />
            <R x={378} y={87 + i * 34} w={40} h={12} c={i === 0 ? 'a-acc' : i === 2 ? 'a-accedge' : 'a-mut'} rx={6} />
          </g>
        ))}
        {[22, 38, 30, 52, 44, 60, 36].map((h, i) => (
          <R key={i} x={160 + i * 38} y={276 - h} w={22} h={h} c={i === 5 ? 'a-acc' : 'a-hi'} rx={5} />
        ))}
      </svg>
    )
  }
  if (k === 'chat') {
    return (
      <svg {...VB}>
        <R x={110} y={16} w={260} h={288} c="a-bg" rx={22} />
        <R x={110} y={16} w={260} h={288} c="a-edge" rx={22} />
        <R x={110} y={16} w={260} h={46} c="a-srf" rx={22} />
        <R x={110} y={40} w={260} h={22} c="a-srf" rx={0} />
        <Dot x={140} y={40} r={12} c="a-acc" />
        <R x={162} y={34} w={80} h={8} c="a-ink" rx={4} />
        <R x={162} y={46} w={48} h={6} c="a-mut" rx={3} />
        <R x={130} y={78} w={150} h={40} c="a-hi" rx={14} />
        <R x={142} y={92} w={100} h={8} c="a-mut" rx={4} />
        {v === '0' && (
          <>
            <R x={220} y={130} w={130} h={34} c="a-acc" rx={14} />
            <R x={130} y={176} w={170} h={54} c="a-hi" rx={14} />
            <R x={142} y={190} w={120} h={8} c="a-mut" rx={4} />
            <R x={142} y={206} w={86} h={8} c="a-mut" rx={4} />
            {[130, 202, 274].map((x) => (
              <R key={x} x={x} y={246} w={64} h={30} c="a-accedge" rx={15} />
            ))}
          </>
        )}
        {v === '1' && (
          <>
            <R x={240} y={130} w={110} h={34} c="a-acc" rx={14} />
            <R x={130} y={176} w={150} h={40} c="a-hi" rx={14} />
            <R x={142} y={190} w={100} h={8} c="a-mut" rx={4} />
            <R x={130} y={232} w={100} h={34} c="a-accedge" rx={17} />
            <R x={238} y={232} w={100} h={34} c="a-srf" rx={17} />
          </>
        )}
        {v === '2' && (
          <>
            <R x={200} y={130} w={150} h={40} c="a-acc" rx={14} />
            <R x={130} y={182} w={190} h={40} c="a-hi" rx={14} />
            <R x={142} y={196} w={150} h={8} c="a-mut" rx={4} />
            <R x={130} y={234} w={130} h={38} c="a-hi" rx={14} />
            <R x={142} y={248} w={70} h={8} c="a-mut" rx={4} />
            <Dot x={338} y={252} r={10} c="a-acc" />
          </>
        )}
        <R x={126} y={280} w={190} h={16} c="a-srf" rx={8} />
        <Dot x={344} y={288} r={9} c="a-acc" />
      </svg>
    )
  }
  return (
    <svg {...VB}>
      <R x={170} y={8} w={140} h={304} c="a-bg" rx={28} />
      <R x={170} y={8} w={140} h={304} c="a-edge" rx={28} />
      <R x={212} y={18} w={56} h={8} c="a-srf" rx={4} />
      <R x={184} y={40} w={112} h={14} c="a-ink" rx={5} />
      <R x={184} y={60} w={70} h={8} c="a-mut" rx={4} />
      {v === '0' && (
        <>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <R key={i} x={184 + (i % 3) * 38} y={84 + Math.floor(i / 3) * 40} w={34} h={34} c={i === 4 ? 'a-acc' : 'a-hi'} rx={9} />
          ))}
          <R x={184} y={176} w={112} h={10} c="a-mut" rx={5} />
          <R x={184} y={194} w={80} h={10} c="a-mut" rx={5} />
        </>
      )}
      {v === '1' &&
        [0, 1, 2].map((i) => (
          <g key={i}>
            <R x={184} y={84 + i * 56} w={112} h={48} c="a-hi" rx={12} />
            <R x={192} y={94 + i * 56} w={28} h={28} c={i === 0 ? 'a-acc' : 'a-srf'} rx={8} />
            <R x={228} y={98 + i * 56} w={56} h={8} c="a-ink" rx={4} />
            <R x={228} y={112 + i * 56} w={36} h={6} c="a-mut" rx={3} />
          </g>
        ))}
      {v === '2' && (
        <>
          <Dot x={240} y={110} r={26} c="a-hi" />
          <Dot x={240} y={110} r={11} c="a-acc" />
          <R x={200} y={152} w={80} h={12} c="a-ink" rx={6} />
          <R x={184} y={182} w={112} h={28} c="a-srf" rx={10} />
          <R x={184} y={218} w={112} h={28} c="a-srf" rx={10} />
          <R x={194} y={192} w={50} h={7} c="a-mut" rx={3} />
          <R x={194} y={228} w={64} h={7} c="a-mut" rx={3} />
        </>
      )}
      <R x={184} y={270} w={112} h={30} c="a-acc" rx={15} />
    </svg>
  )
}

type Props = { id: string; kind: string; radius?: number; className?: string } & Omit<ComponentProps<typeof motion.div>, 'id' | 'className' | 'style'>

// Обложка плитки и истории: общий layoutId, поэтому история раскрывается из плитки.
export function WorkCover({ id, kind, radius = 22, className = '', ...rest }: Props) {
  return (
    <motion.div layoutId={`cv-${id}`} className={`cover ${className}`} style={{ borderRadius: radius }} transition={{ type: 'spring', duration: 0.6, bounce: 0.1 }} {...rest}>
      {kind.startsWith('/media/works/') ? (
        // Загруженная обложка (кабинет): на весь блок, без полей рисованной.
        // eslint-disable-next-line @next/next/no-img-element -- отдаёт наш /media, оптимизатор изображений не нужен
        <img className="cover-img" src={kind} alt="" decoding="async" />
      ) : (
        <div className="cover-art" aria-hidden="true">
          <Art kind={kind} />
        </div>
      )}
    </motion.div>
  )
}
