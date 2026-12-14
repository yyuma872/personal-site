import { getEnv } from './env'

// Только node runtime: импортируется из instrumentation.ts динамически при NEXT_RUNTIME === 'nodejs',
// поэтому сборка edge-бандла не видит process.exit (Next › Instrumentation › Importing runtime-specific code).
// Next 16 при исключении в register процесс не завершает (сервер слушает порт и отвечает 500),
// поэтому завершаем сами: на VPS это видно как падение контейнера, а не как «живой» сервер.
export function checkEnvOrExit() {
  try {
    getEnv()
  } catch (e) {
    // Сообщение parseEnv содержит только имена переменных и требования, без значений.
    console.error((e as Error).message)
    process.exit(1)
  }
}
