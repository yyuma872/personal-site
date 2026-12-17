'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'motion/react'
import { EASE_OUT } from '@/components/shell/motion'
import { uploadDocument } from '@/components/dashboard/documents/upload'
import { WidgetHead } from './parts'

// Быстрая загрузка в раздел «Прочее». После ответа панель перечитывается: обновится «Последние документы».
export function QuickUpload() {
  const router = useRouter()
  const [over, setOver] = useState(false)
  const [file, setFile] = useState<{ name: string; key: number; pct: number; done: boolean } | null>(null)
  const [error, setError] = useState('')

  const take = async (f: File | undefined) => {
    if (!f || (file && !file.done)) return
    const key = Date.now()
    setError('')
    setFile({ name: f.name, key, pct: 0, done: false })
    try {
      await uploadDocument(f, 'other', (p) => setFile({ name: f.name, key, pct: p.pct, done: false }))
      setFile({ name: f.name, key, pct: 100, done: true })
      router.refresh()
    } catch (e) {
      setFile(null)
      setError((e as Error).message)
    }
  }

  return (
    <>
      <WidgetHead id="quickUpload" />
      <div
        className={'up-zone' + (over ? ' is-over' : '')}
        data-quick-upload=""
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          take(e.dataTransfer.files[0])
        }}
      >
        {file ? (
          <div className="up-file" key={file.key} aria-live="polite">
            <b>{file.name}</b>
            <div className="up-bar">
              <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: file.pct / 100 }} transition={{ duration: 0.3, ease: EASE_OUT }} />
            </div>
            <span className="up-hint">{file.done ? 'Сохранено в «Документах»' : 'Загружаю и шифрую…'}</span>
          </div>
        ) : error ? (
          <span className="up-hint field-error" role="alert">
            {error}
          </span>
        ) : (
          <span className="up-hint">Перетащите файл сюда</span>
        )}
        <label className="btn btn-primary btn-sm">
          Загрузить
          <input type="file" className="sr-only" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" onChange={(e) => (take(e.target.files?.[0]), (e.target.value = ''))} />
        </label>
      </div>
    </>
  )
}
