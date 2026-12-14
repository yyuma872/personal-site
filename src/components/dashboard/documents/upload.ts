import { MAX_DOC_BYTES, type Category, type DocItem } from '@/lib/documents'

// Выгрузка через XHR: у fetch нет прогресса отправки. Шифрует сервер, поэтому этапы честные:
// «Загружаю» — пока уходят байты, «Шифрую» — пока сервер шифрует и кладёт в хранилище, «Готово» — ответ 201.
export type UploadStage = 'upload' | 'encrypt' | 'done'
export type UploadProgress = { stage: UploadStage; pct: number }

const MESSAGES: Record<number, string> = {
  413: 'Файл больше 4 МБ',
  415: 'Нужен PDF, PNG или JPG',
  401: 'Сессия закончилась, войдите снова',
  403: 'Нет доступа',
  429: 'Слишком часто, подождите минуту',
}

export function uploadDocument(file: File, category: Category, onProgress: (p: UploadProgress) => void): Promise<DocItem> {
  if (file.size > MAX_DOC_BYTES) return Promise.reject(new Error(MESSAGES[413]))
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    form.set('category', category)
    form.set('file', file)
    xhr.open('POST', '/api/documents')
    xhr.responseType = 'json'
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress({ stage: 'upload', pct: Math.round((e.loaded / e.total) * 90) })
    }
    xhr.upload.onload = () => onProgress({ stage: 'encrypt', pct: 95 })
    xhr.onload = () => {
      if (xhr.status === 201) {
        onProgress({ stage: 'done', pct: 100 })
        resolve((xhr.response as { doc: DocItem }).doc)
      } else reject(new Error(MESSAGES[xhr.status] ?? 'Не удалось загрузить'))
    }
    xhr.onerror = () => reject(new Error('Нет связи с сервером'))
    onProgress({ stage: 'upload', pct: 0 })
    xhr.send(form)
  })
}
