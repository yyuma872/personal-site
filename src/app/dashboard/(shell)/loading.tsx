import { Bone, Skeleton } from '@/components/shell/Skeleton'
import { WIDGETS, DEFAULT_LAYOUT } from '@/lib/dashboard/layout'

// Скелетон той же геометрии, что и панель: шапка и сетка блоков по порядку по умолчанию.
export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton>
        <header className="page-head">
          <div className="sk-line">
            <Bone w={160} h={12} />
            <Bone w={280} h={44} r={12} />
          </div>
          <Bone w={150} h={44} r={22} />
        </header>
        <div className="dash-grid">
          {DEFAULT_LAYOUT.map((id) => (
            <div key={id} className={`widget-sk w-${WIDGETS[id].size}`} data-sk-block="">
              <Bone w="44%" h={14} />
              <Bone w={id === 'orderClicks' ? '28%' : '60%'} h={id === 'orderClicks' ? 64 : 24} r={10} />
              {WIDGETS[id].size !== 'S' && <Bone w="100%" h="100%" r={12} />}
            </div>
          ))}
        </div>
      </Skeleton>
    </div>
  )
}
