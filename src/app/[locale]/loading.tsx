import { Bone, Skeleton } from '@/components/shell/Skeleton'

// Загрузка страницы: только скелетон по геометрии hero, без спиннера.
export default function Loading() {
  return (
    <main id="main" aria-busy="true">
      <Skeleton className="wrap page-sk">
        <Bone className="wmb" />
        <Bone className="sb" />
      </Skeleton>
    </main>
  )
}
