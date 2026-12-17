import { Bone, Skeleton } from '@/components/shell/Skeleton'
import '@/styles/documents.css'

// Скелетон той же геометрии, что и раздел: шапка, зона загрузки, поиск и строки списка.
export default function Loading() {
  return (
    <div aria-busy="true" className="docs-page">
      <Skeleton>
        <header className="page-head">
          <div className="sk-line">
            <Bone w={110} h={12} />
            <Bone w={300} h={44} r={12} />
            <Bone w={260} h={14} />
          </div>
        </header>
        <div className="docs">
          <div className="docs-main">
            <Bone w="100%" h={88} r={21} />
            <Bone w="100%" h={44} r={22} />
            <ul className="doc-rows">
              {[64, 52, 71, 58].map((w) => (
                <li key={w}>
                  <div className="doc doc-sk" data-sk-block="">
                    <Bone w={40} h={44} r={8} />
                    <span className="doc-text">
                      <Bone w={`${w}%`} h={15} />
                      <Bone w="38%" h={12} />
                    </span>
                    <Bone w={28} h={28} r={8} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="docs-aside">
            <Bone w="100%" h={360} r={21} />
          </div>
        </div>
      </Skeleton>
    </div>
  )
}
