'use client'
import { useEffect, useRef, useState } from 'react'
import { ApiError, uploadFile, type WebApp } from './webapp'
import { Check, Cross, File as FileIcon, Info, Photo } from './icons'

type Item = {
  id: number
  name: string
  size: number
  photo: boolean
  thumb: string | null
  state: 'uploading' | 'done' | 'error'
  progress: number
  error?: string
}

const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} МБ`)

export function UploadPanel({ tg }: { tg: WebApp }) {
  const [items, setItems] = useState<Item[]>([])
  const seq = useRef(0)
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const patch = (id: number, p: Partial<Item>) => setItems((all) => all.map((i) => (i.id === id ? { ...i, ...p } : i)))

  async function run(files: FileList | null) {
    if (!files) return
    for (const file of Array.from(files)) {
      const id = ++seq.current
      const photo = file.type.startsWith('image/')
      let thumb: string | null = null
      if (photo) {
        thumb = URL.createObjectURL(file)
        urls.current.push(thumb)
      }
      setItems((all) => [
        {
          id,
          name: file.name,
          size: file.size,
          photo,
          thumb,
          state: 'uploading',
          progress: 0,
        },
        ...all,
      ])
      try {
        await uploadFile(tg, file, (progress) => patch(id, { progress }))
        patch(id, { state: 'done', progress: 100 })
      } catch (e) {
        patch(id, {
          state: 'error',
          error: e instanceof ApiError ? e.message : 'Не получилось, попробуйте ещё раз',
        })
      }
    }
  }

  const pick = (kind: 'photo' | 'file') => (
    <label className="pick" data-pick={kind}>
      <span className="ico">{kind === 'photo' ? <Photo /> : <FileIcon />}</span>
      <span>
        <b>{kind === 'photo' ? 'Фото' : 'Файлы'}</b>
        <small>{kind === 'photo' ? 'Галерея или камера' : 'Макеты, архивы, видео'}</small>
      </span>
      <input
        type="file"
        multiple
        accept={kind === 'photo' ? 'image/*' : undefined}
        aria-label={kind === 'photo' ? 'Выбрать фото' : 'Выбрать файлы'}
        onChange={(e) => {
          void run(e.target.files)
          e.target.value = ''
        }}
      />
    </label>
  )

  return (
    <section className="panel" role="tabpanel" aria-labelledby="tab-upload">
      <h1 className="tg-h1">
        Фото и <em className="hl">файлы</em>
      </h1>
      <p className="intro">Всё ложится во «Входящие» базы знаний. Файл до 4 МБ.</p>
      <div className="picks">
        {pick('photo')}
        {pick('file')}
      </div>
      <p className="docs-note">
        <Info />
        <span>Документы сюда не загружаются. Паспорт, договоры и справки кладите в кабинет: там вход с паролем и вторым фактором.</span>
      </p>
      {items.length > 0 && (
        <div className="sec">
          <div className="sec-head">
            <h2 id="queue-h">Очередь</h2>
            <span className="count">{items.length}</span>
          </div>
          <ul className="cells" aria-labelledby="queue-h">
            {items.map((it) => (
              <li key={it.id}>
                <div className="up" data-state={it.state}>
                  <span className="thumb">
                    {it.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element -- локальный blob: превью, оптимизатор не нужен
                      <img src={it.thumb} alt="" />
                    ) : (
                      (it.name.split('.').pop() ?? 'ФАЙЛ').slice(0, 4).toUpperCase()
                    )}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="up-name">{it.name}</div>
                    {it.state === 'uploading' ? (
                      <>
                        <div className="meta">
                          {mb(it.size)} · {Math.round(it.progress)}%
                        </div>
                        <div className="bar" role="progressbar" aria-label={`Загрузка ${it.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(it.progress)}>
                          <i
                            style={{
                              transform: `scaleX(${it.progress / 100})`,
                            }}
                          />
                        </div>
                      </>
                    ) : it.state === 'done' ? (
                      <div className="meta">{mb(it.size)} · Готово</div>
                    ) : (
                      <div className="meta">{it.error}</div>
                    )}
                  </div>
                  {it.state === 'done' ? (
                    <span className="done-mark" role="img" aria-label="Загружено">
                      <Check />
                    </span>
                  ) : it.state === 'error' ? (
                    <button type="button" className="text-btn" aria-label={`Убрать ${it.name}`} onClick={() => setItems((all) => all.filter((i) => i.id !== it.id))}>
                      <Cross />
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
