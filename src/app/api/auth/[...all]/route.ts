import { toNextJsHandler } from 'better-auth/next-js'
import { getAuth } from '@/server/auth'

// Все эндпоинты Better Auth: вход, второй фактор, выход. Регистрация закрыта (disableSignUp).
export const { GET, POST } = toNextJsHandler((request) => getAuth().handler(request))
