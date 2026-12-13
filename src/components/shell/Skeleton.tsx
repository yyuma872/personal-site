import type { CSSProperties, ReactNode } from 'react'

// Скелетон по форме контента (DESIGN.md › Скелетон): блоки тех же размеров, что и настоящий контент.
// Спиннеров нет. Сам скелетон скрыт от чтения с экрана, aria-busy ставит контейнер.
export function Skeleton({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div data-skeleton="" aria-hidden="true" className={className}>
      {children}
    </div>
  )
}

type BoneProps = { className?: string; w?: CSSProperties['width']; h?: CSSProperties['height']; r?: CSSProperties['borderRadius'] }

export function Bone({ className, w, h, r }: BoneProps) {
  return <span className={className ? `bone ${className}` : 'bone'} style={{ width: w, height: h, borderRadius: r }} />
}
