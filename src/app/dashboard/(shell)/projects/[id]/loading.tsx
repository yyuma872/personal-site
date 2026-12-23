import { Bone, Skeleton } from '@/components/shell/Skeleton'
import '@/styles/projects.css'

export default function Loading() {
  return (
    <div aria-busy="true" className="pj-page pj-one">
      <Skeleton>
        <header className="page-head">
          <div className="sk-line">
            <Bone w={110} h={14} />
            <Bone w={320} h={44} r={12} />
            <Bone w={240} h={14} />
          </div>
        </header>
        <div className="pj-summary" data-sk-block="">
          <div className="sk-line">
            <Bone w="50%" h={28} />
            <Bone h={8} />
          </div>
          <div className="sk-line">
            <Bone w="80%" h={14} />
            <Bone w="60%" h={14} />
            <Bone w="70%" h={14} />
          </div>
        </div>
        <div className="pj-sec">
          <Bone h={240} r={14} />
        </div>
      </Skeleton>
    </div>
  )
}
