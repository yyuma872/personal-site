// Заголовок Range (RFC 9110), только один диапазон. null: заголовок игнорируется и отдаётся весь файл.
export function parseRange(header: string | null, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!m || (!m[1] && !m[2])) return null
  if (!m[1]) {
    // bytes=-n: последние n байт.
    const n = Number(m[2])
    return n && size ? { start: Math.max(0, size - n), end: size - 1 } : 'unsatisfiable'
  }
  const start = Number(m[1])
  const end = m[2] ? Number(m[2]) : size - 1
  if (m[2] && end < start) return null
  return start < size ? { start, end: Math.min(end, size - 1) } : 'unsatisfiable'
}
