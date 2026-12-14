#!/usr/bin/env bash
# Зашифрованный бэкап БД: pg_dump (custom) → age → backup-YYYYMMDD-HHMM.dump.enc (время UTC).
# Открытый дамп на диск не попадает: pg_dump пишет в канал, age шифрует на лету, файл появляется после успеха.
#
# Нужно в окружении:
#   DATABASE_URL            строка подключения к БД (читается из окружения, в репозитории её нет)
#   BACKUP_AGE_RECIPIENT    публичный ключ age (age1...) ИЛИ
#   BACKUP_AGE_RECIPIENTS_FILE  файл с публичными ключами (по одному в строке)
# Необязательно:
#   BACKUP_DIR              куда писать (по умолчанию ./backups)
#   BACKUP_KEEP_DAYS        удалять свои бэкапы старше N дней (по умолчанию не удаляет)
# Приватный ключ (identity) для бэкапа не нужен и на сервере с БД не хранится: он нужен только для restore.sh.
# Подробности: docs/project/backup.md
set -euo pipefail
umask 077

: "${DATABASE_URL:?DATABASE_URL не задан}"
args=()
if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
  args+=(-r "$BACKUP_AGE_RECIPIENT")
elif [ -n "${BACKUP_AGE_RECIPIENTS_FILE:-}" ]; then
  args+=(-R "$BACKUP_AGE_RECIPIENTS_FILE")
else
  echo "Задайте BACKUP_AGE_RECIPIENT (публичный ключ age1...) или BACKUP_AGE_RECIPIENTS_FILE: без шифрования бэкап не делается." >&2
  exit 1
fi
for bin in pg_dump age; do
  command -v "$bin" >/dev/null || { echo "Не найдена команда $bin." >&2; exit 1; }
done

dir="${BACKUP_DIR:-backups}"
mkdir -p "$dir"
out="$dir/backup-$(date -u +%Y%m%d-%H%M).dump.enc"
tmp="$out.partial"
trap 'rm -f "$tmp"' EXIT

# pipefail: сбой pg_dump обрывает всё, неполный файл не будет выдан за бэкап.
# Строка подключения идёт аргументом pg_dump (видна в ps тому же пользователю ОС): запускать под отдельным пользователем.
pg_dump --format=custom --no-owner --no-acl --dbname="$DATABASE_URL" | age "${args[@]}" -o "$tmp"
[ -s "$tmp" ] || { echo "Бэкап пуст, файл не создан." >&2; exit 1; }
mv "$tmp" "$out"

if [ -n "${BACKUP_KEEP_DAYS:-}" ]; then
  find "$dir" -maxdepth 1 -name 'backup-*.dump.enc' -type f -mtime "+$BACKUP_KEEP_DAYS" -delete
fi

echo "$out ($(wc -c <"$out") байт)"
