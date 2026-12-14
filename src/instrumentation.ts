// Next.js вызывает register один раз при старте сервера, до первого запроса.
// Проверяем окружение сразу: с неверным DOCS_KEK (или без него) сервер не должен стартовать.
// Next 16 при исключении в register процесс не завершает (сервер слушает порт и отвечает 500),
// поэтому завершаем сами: на VPS это видно как падение контейнера, а не как «живой» сервер.
// При сборке register не вызывается, поэтому `next build` проходит без переменных.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { getEnv } = await import('./env')
  try {
    getEnv()
  } catch (e) {
    // Сообщение parseEnv содержит только имена переменных и требования, без значений.
    console.error((e as Error).message)
    process.exit(1)
  }
}
