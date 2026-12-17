// Ошибки сети и Telegram могут нести URL с токеном (…/file/bot<token>/…): в лог идёт только очищенное сообщение.
export function redact(e: unknown, token: string): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.split(token).join('<token>')
}
