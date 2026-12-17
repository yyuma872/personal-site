// Next.js вызывает register один раз при старте сервера, до первого запроса.
// С неверным окружением (DOCS_KEK, BETTER_AUTH_*, OWNER_EMAIL) сервер не должен стартовать.
// При сборке register не вызывается, поэтому `next build` проходит без переменных.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkEnvOrExit } = await import('./instrumentation-node')
    checkEnvOrExit()
  }
}
