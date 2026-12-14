import { Bone, Skeleton } from '@/components/shell/Skeleton'
import '@/styles/portfolio-admin.css'

// Скелетон той же геометрии, что и раздел: шапка, строки работ и карточка превью.
export default function Loading() {
  return (
    <div aria-busy="true" className="pf-page">
      <Skeleton>
        <header className="page-head">
          <div className="sk-line">
            <Bone w={110} h={12} />
            <Bone w={300} h={44} r={12} />
            <Bone w={260} h={14} />
          </div>
        </header>
        <div className="pf">
          <ul className="pf-list">
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} className="work-sk" data-sk-block="">
                <span style={{ width: 36 }} />
                <Bone w={88} h={64} r={10} />
                <span className="sk-line" style={{ flex: 1 }}>
                  <Bone w="50%" h={14} />
                  <Bone w="30%" h={12} />
                </span>
                <Bone w={52} h={32} r={16} />
              </li>
            ))}
          </ul>
          <aside className="pf-side">
            <Bone h={420} r={22} />
          </aside>
        </div>
      </Skeleton>
    </div>
  )
}
