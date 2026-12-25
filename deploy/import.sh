#!/usr/bin/env bash
# Перенести базу и файлы с Vercel (Neon и R2) на свой сервер. Запуск: sudo bash deploy/import.sh
# ЗАМЕНЯЕТ всё, что есть в базе на этом сервере. На Neon и R2 только читает.
# До запуска впишите в deploy/.env прежние DOCS_KEK и BETTER_AUTH_SECRET из Vercel: иначе не откроются документы и вход.
set -euo pipefail
cd "$(dirname "$0")"
dc() { docker compose "$@"; }

echo "Все данные этого сервера будут заменены данными с Vercel."
read -rp "Прежние DOCS_KEK и BETTER_AUTH_SECRET уже в deploy/.env? Напишите «да»: " ok
[ "$ok" = "да" ] || { echo "Остановлено, ничего не изменено."; exit 1; }
# Значения не видны при вводе и не остаются в истории команд.
read -rsp "DATABASE_URL из Vercel: " SOURCE_DATABASE_URL; echo
read -rp "S3_ENDPOINT (Enter, если файлы переносить не надо): " S3_ENDPOINT
if [ -n "$S3_ENDPOINT" ]; then
  read -rp "S3_BUCKET: " S3_BUCKET
  read -rp "S3_ACCESS_KEY_ID: " S3_ACCESS_KEY_ID
  read -rsp "S3_SECRET_ACCESS_KEY: " S3_SECRET_ACCESS_KEY; echo
fi
export SOURCE_DATABASE_URL S3_ENDPOINT S3_BUCKET="${S3_BUCKET:-}" S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:-}" S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:-}"

dc up -d --wait db
# Не вышло — снова включить сайт с прежними данными.
failed() { [ "$?" = 0 ] || { echo "Перенос не удался, база на этом сервере прежняя. Включаю сайт обратно." >&2; dc start app caddy; }; }
trap failed EXIT
dc stop app caddy
if [ -n "$S3_ENDPOINT" ]; then
  echo "Копирую файлы…"
  dc run --rm --no-deps -T -v personal-site_files:/files \
    -e RCLONE_CONFIG_SRC_TYPE=s3 -e RCLONE_CONFIG_SRC_PROVIDER=Cloudflare -e RCLONE_CONFIG_SRC_REGION=auto -e RCLONE_CONFIG_SRC_ENDPOINT="$S3_ENDPOINT" \
    -e RCLONE_CONFIG_SRC_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" -e RCLONE_CONFIG_SRC_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
    -e S3_BUCKET jobs sh -c 'rclone copy "src:$S3_BUCKET" /files --config /dev/null --stats-one-line -v && chown -R 1000:1000 /files && echo "Файлов: $(find /files -type f | wc -l)"'
fi
echo "Копирую базу…"
# Сначала весь дамп в файл, потом замена одной транзакцией: обрыв связи не оставит полбазы.
dc run --rm --no-deps -T -e SOURCE_DATABASE_URL jobs bash -euo pipefail -c '
  pg_dump --no-owner --no-acl -n public -n drizzle -d "$SOURCE_DATABASE_URL" > /tmp/source.sql
  { echo "drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;"
    grep -vE "^CREATE SCHEMA public;$" /tmp/source.sql; } | PGOPTIONS=--client-min-messages=warning psql -q -1 -v ON_ERROR_STOP=1 >/dev/null
  psql -Atc "select '"'"'Документов: '"'"' || (select count(*) from documents) || '"'"', заявок: '"'"' || (select count(*) from leads) || '"'"', работ: '"'"' || (select count(*) from works)"'
echo "Данные перенесены. Теперь: sudo bash deploy/update.sh"
