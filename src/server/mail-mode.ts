// Чем отправлять письма. 'file' (запись в файл вместо отправки) нужен e2e: он включается только на localhost
// и вне Vercel, поэтому на боевом сайте забытая MAIL_CAPTURE_FILE ничего не делает.
type MailEnv = { SMTP_URL?: string; MAIL_FROM?: string; MAIL_CAPTURE_FILE?: string; BETTER_AUTH_URL: string; VERCEL?: string }

export function mailMode(env: MailEnv): 'smtp' | 'file' | 'off' {
  const host = new URL(env.BETTER_AUTH_URL).hostname
  if (env.MAIL_CAPTURE_FILE && !env.VERCEL && (host === 'localhost' || host === '127.0.0.1')) return 'file'
  return env.SMTP_URL && env.MAIL_FROM ? 'smtp' : 'off'
}
