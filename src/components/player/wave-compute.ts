import { analyzeWave, encodeWave } from '@/lib/music/wave'

// Волна из самого файла, в фоне при первом воспроизведении. OfflineAudioContext только разбирает файл:
// звук по-прежнему играет обычный audio, iPhone его не глушит. Большие файлы не трогаем.
export const MAX_ANALYZE_BYTES = 40 * 1024 * 1024
const RATE = 22050

export async function computeWave(url: string): Promise<Uint8Array> {
  const res = await fetch(url)
  if (!res.ok) throw new Error('wave: файл не получен')
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await res.arrayBuffer())
  return encodeWave(analyzeWave(audio.getChannelData(0), RATE))
}
