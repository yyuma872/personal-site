import Link from 'next/link'
import { WidgetHead } from './parts'

// До задачи 6 загружать некуда: показываем пустое состояние со ссылкой на раздел.
export function QuickUpload() {
  return (
    <>
      <WidgetHead id="quickUpload" />
      <div className="w-empty">
        <b>Документов пока нет</b>
        <span className="small">
          Загрузка будет в <Link href="/dashboard/documents">разделе «Документы»</Link>
        </span>
      </div>
    </>
  )
}
