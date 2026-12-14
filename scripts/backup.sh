#!/usr/bin/env bash
# Зашифрованный бэкап БД: pg_dump (custom) → age → backup-YYYYMMDD-HHMM.dump.enc (время UTC).
# Открытый дамп на диск не попадает: pg_dump пишет в канал, age шифрует на лету, файл появляется после успеха.
#
# Нужно в окружении:
#   DATABASE_URL            строка подключения к БД (читается из окружения, в репозитории её нет) ИЛИ
#   PGHOST/PGPORT/PGUSER/PGDATABASE и PGPASSWORD или PGPASSFILE (стандартные переменные libpq)
#   BACKUP_AGE_RECIPIENT    публичный ключ age (age1...) ИЛИ
#   BACKUP_AGE_RECIPIENTS_FILE  файл с публичными ключами (по одному в строке)
# Необязательно:
#   BACKUP_DIR              куда писать (по умолчанию ./backups, каталог в .gitignore)
#   BACKUP_KEEP_DAYS        удалять свои бэкапы старше N дней (по умолчанию не удаляет)
# Приватный ключ (identity) для бэкапа не нужен и на сервере с БД не хранится: он нужен только для restore.sh.
# Подробности: docs/project/backup.md
set -euo pipefail
umask 077

# Строка подключения не идёт аргументом pg_dump (аргументы видны в ps всем пользователям ОС):
# DATABASE_URL разбирается в переменные PG*, окружение процесса видно только его пользователю и root.
urldecode() { local s="$1"; printf '%b' "${s//%/\\x}"; }
if [ -n "${DATABASE_URL:-}" ]; then
  re='^postgres(ql)?://([^:@/?]*)(:([^@/?]*))?@([^:/?]+)(:([0-9]+))?/([^?]+)(\?(.*))?$'
  [[ "$DATABASE_URL" =~ $re ]] || { echo "DATABASE_URL не разобран (нужен postgres://user:password@host:port/db). Можно задать PGHOST, PGUSER, PGDATABASE, PGPASSWORD." >&2; exit 1; }
  export PGUSER; PGUSER=$(urldecode "${BASH_REMATCH[2]}")
  export PGPASSWORD; PGPASSWORD=$(urldecode "${BASH_REMATCH[4]}")
  export PGHOST="${BASH_REMATCH[5]}"
  export PGPORT="${BASH_REMATCH[7]:-5432}"
  export PGDATABASE; PGDATABASE=$(urldecode "${BASH_REMATCH[8]}")
  query="${BASH_REMATCH[10]}"
  if [[ "&$query&" =~ \&sslmode=([a-z-]+)\& ]]; then export PGSSLMODE="${BASH_REMATCH[1]}"; fi
  unset DATABASE_URL
elif [ -z "${PGDATABASE:-}" ]; then
  echo "Задайте DATABASE_URL или PGDATABASE (с PGHOST, PGUSER, PGPASSWORD/PGPASSFILE)." >&2
  exit 1
fi
if [ -n "${BACKUP_KEEP_DAYS:-}" ] && ! [[ "$BACKUP_KEEP_DAYS" =~ ^[0-9]+$ ]]; then
  echo "BACKUP_KEEP_DAYS: нужно целое число дней." >&2
  exit 1
fi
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

# pipefail: сбой pg_dump обрывает всё, неполный файл не будет выдан за бэкап. Подключение из переменных PG*.
pg_dump --format=custom --no-owner --no-acl | age "${args[@]}" -o "$tmp"
[ -s "$tmp" ] || { echo "Бэкап пуст, файл не создан." >&2; exit 1; }
mv "$tmp" "$out"

if [ -n "${BACKUP_KEEP_DAYS:-}" ]; then
  find "$dir" -maxdepth 1 -name 'backup-*.dump.enc' -type f -mtime "+$BACKUP_KEEP_DAYS" -delete
fi

echo "$out ($(wc -c <"$out") байт)"
