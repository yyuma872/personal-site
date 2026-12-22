import { Bone, Skeleton } from '@/components/shell/Skeleton'
import '@/styles/projects.css'

export default function Loading() {
  return (
    <div aria-busy="true" className="pj-page">
      <Skeleton>
        <header className="page-head">
          <div className="sk-line">
            <Bone w={110} h={12} />
            <Bone w={300} h={44} r={12} />
            <Bone w={220} h={14} />
          </div>
        </header>
        <ul className="pj-list">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="pj-sk" data-sk-block="">
              <Bone w="40%" h={16} />
              <Bone w="70%" h={12} />
            </li>
          ))}
        </ul>
      </Skeleton>
    </div>
  )
}
