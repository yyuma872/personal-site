import 'server-only'
import { appendFile } from 'node:fs/promises'
import nodemailer from 'nodemailer'
import { getEnv } from '@/env'
import { mailMode } from './mail-mode'

export const currentMailMode = () => mailMode({ ...getEnv(), VERCEL: process.env.VERCEL })

export async function sendMail(message: { to: string; subject: string; text: string }): Promise<void> {
  const env = getEnv()
  const mode = currentMailMode()
  if (mode === 'off') throw new Error('почта не настроена')
  if (mode === 'file') return appendFile(env.MAIL_CAPTURE_FILE!, `${JSON.stringify(message)}\n`, { mode: 0o600 })
  // requireTLS: пароль от почты и код не уходят по открытому соединению, даже если сервер не предложил STARTTLS.
  const transport = nodemailer.createTransport({ url: env.SMTP_URL, requireTLS: true, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 })
  await transport.sendMail({ from: env.MAIL_FROM, ...message })
}
