import { getAuth } from '@/server/auth'

// Снаружи открыто только то, чем пользуются экран входа и приложение (desktop/). У Better Auth есть и другие адреса,
// где хватает сессии и пароля: показать секрет TOTP, выдать резервные коды, отключить второй фактор, сменить пароль,
// закрыть чужие сессии. Вошедший взломщик пароль уже знает, поэтому для браузера их нет. Серверу (auth.api) доступно всё.
const OPEN = new Set(['sign-in/email', 'sign-out', 'two-factor/verify-totp', 'two-factor/verify-backup-code'].map((p) => `/api/auth/${p}`))

export async function POST(request: Request) {
  if (!OPEN.has(new URL(request.url).pathname)) return new Response(null, { status: 404 })
  return getAuth().handler(request)
}
