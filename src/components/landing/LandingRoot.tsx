'use client'

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react'
import { startLanding } from './engine'

// Корень главной: запускает движок на холстах и отдаёт форме команду «самолётик, лети».
const PlaneContext = createContext<() => void>(() => {})
export const useLaunchPlane = () => useContext(PlaneContext)

export function LandingRoot({ wordFont, children }: { wordFont: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const plane = useRef(() => {})
  const launch = useCallback(() => plane.current(), [])
  useEffect(() => {
    const engine = startLanding(ref.current!, wordFont)
    plane.current = engine.launchPlane
    return () => {
      plane.current = () => {}
      engine.destroy()
    }
  }, [wordFont])
  return (
    <PlaneContext value={launch}>
      <div ref={ref} className="lp" id="top">
        {children}
      </div>
    </PlaneContext>
  )
}
