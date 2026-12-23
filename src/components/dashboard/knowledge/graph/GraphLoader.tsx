'use client'

import dynamic from 'next/dynamic'

// d3-force и отрисовка грузятся отдельным чанком и только в браузере.
export const GraphLoader = dynamic(() => import('./GraphView').then((m) => m.GraphView), {
  ssr: false,
  loading: () => <div className="kb-graph" aria-busy="true" style={{ minHeight: 480 }} />,
})
