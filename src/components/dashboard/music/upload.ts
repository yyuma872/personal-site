import { audioMime, metaFromName } from '@/lib/music/files'
import { MAX_AUDIO_BYTES, MAX_TEXT, type Track } from '@/lib/music/types'
import { deleteTrack, finishUpload, setCover, startUpload } from '@/server/music'
import { createUploadQueue } from './upload-queue'

// Один файл: теги в браузере, адрес, PUT с прогрессом, подтверждение, обложка.

const CORS_HELP = 'Хранилище не приняло файл. Проверьте CORS бакета: Cloudflare R2 → бакет → Settings → CORS Policy, шаги в docs/project/music.md.'

async function tags(file: File) {
  const named = metaFromName(file.name)
  try {
    // Отдельный чанк: библиотека нужна только при загрузке.
    const { parseBlob } = await import('music-metadata')
    const { common, format } = await parseBlob(file, { duration: false })
    const text = (v?: string) => v?.trim().slice(0, MAX_TEXT) ?? ''
    return {
      title: text(common.title) || named.title,
      artist: text(common.artist) || named.artist,
      album: text(common.album),
      duration: format.duration ?? 0,
      picture: common.picture?.[0],
    }
  } catch {
    return { ...named, album: '', duration: 0, picture: undefined }
  }
}

// Длительность точнее всего знает сам браузер; если формат он не открывает, берём из тегов.
function durationOf(file: File, fallback: number) {
  return new Promise<number>((resolve) => {
    const url = URL.createObjectURL(file)
    const au = new Audio()
    const done = (value: number) => {
      clearTimeout(timer)
      au.removeAttribute('src')
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(value) && value > 0 && value <= 86_400 ? value : fallback)
    }
    const timer = setTimeout(done, 8000, NaN)
    au.preload = 'metadata'
    au.onloadedmetadata = () => done(au.duration)
    au.onerror = () => done(NaN)
    au.src = url
  })
}

// Картинка из тегов бывает в мегабайты и любого формата: уменьшаем до 800 px в JPEG.
async function shrink(data: Uint8Array, type: string): Promise<File | null> {
  try {
    const img = await createImageBitmap(new Blob([data.slice()], { type }))
    const side = Math.min(img.width, img.height)
    const cv = document.createElement('canvas')
    cv.width = cv.height = Math.min(800, side)
    cv.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, cv.width, cv.height)
    img.close()
    const blob = await new Promise<Blob | null>((resolve) => cv.toBlob(resolve, 'image/jpeg', 0.88))
    return blob && new File([blob], 'cover.jpg', { type: 'image/jpeg' })
  } catch {
    return null
  }
}

function put(upload: { url: string; method: string; headers: Record<string, string> }, file: File, progress: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(upload.method, upload.url)
    for (const [name, value] of Object.entries(upload.headers)) xhr.setRequestHeader(name, value)
    xhr.upload.onprogress = (e) => e.lengthComputable && progress(Math.round((e.loaded / e.total) * 95))
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Хранилище не приняло файл (${xhr.status}). Попробуйте ещё раз.`)))
    xhr.onerror = () => reject(new Error(upload.url.startsWith('/') ? 'Нет связи с сервером.' : CORS_HELP))
    xhr.send(file)
  })
}

export async function uploadTrack(file: File, progress: (pct: number) => void): Promise<Track> {
  if (!audioMime(file.name, file.type)) throw new Error('Это не аудио: подходят mp3, m4a, mp4, flac, wav, ogg, opus и aac.')
  if (file.size > MAX_AUDIO_BYTES) throw new Error('Файл больше 100 МБ.')
  const meta = await tags(file)
  const duration = await durationOf(file, meta.duration)
  const offline = () => {
    throw new Error('Нет связи с сервером.')
  }
  const started = await startUpload({ name: file.name, size: file.size, mime: file.type }).catch(offline)
  if (!started.ok) throw new Error(started.error)
  try {
    await put(started.upload, file, progress)
    const done = await finishUpload(started.id, { title: meta.title, artist: meta.artist, album: meta.album, duration }).catch(offline)
    if (!done.ok) throw new Error(done.error)
    const picture = meta.picture && (await shrink(meta.picture.data, meta.picture.format))
    if (!picture) return done.track
    const form = new FormData()
    form.set('id', started.id)
    form.set('file', picture)
    // Без обложки трек всё равно готов: останется рисованная.
    const covered = await setCover(form).catch(() => null)
    return covered?.ok ? covered.track : done.track
  } catch (e) {
    // Незавершённую запись убираем сразу; если и это не вышло, уберёт ежедневная задача.
    await deleteTrack(started.id).catch(() => {})
    throw e
  }
}

let added: (t: Track) => void = () => {}
export const onUploaded = (fn: (t: Track) => void) => void (added = fn)
// Очередь одна на вкладку: уход в другой раздел загрузку не прерывает.
export const uploads = createUploadQueue(async (file, progress) => added(await uploadTrack(file, progress)))
