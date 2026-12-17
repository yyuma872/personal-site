import { MONOGRAM } from '@/config/site'
import { iconSvg } from '@/lib/og'

export const contentType = 'image/svg+xml'

export default function Icon() {
  return new Response(iconSvg(MONOGRAM), { headers: { 'Content-Type': contentType } })
}
