#!/usr/bin/env bash
# Восстановление БД из backup-*.dump.enc: age -d → pg_restore в указанную БД.
#
# Использование: restore.sh <файл.dump.enc> <строка подключения к целевой БД>
#   (строку можно передать и переменной TARGET_DATABASE_URL, тогда второй аргумент не нужен)
# Нужно в окружении:
#   BACKUP_AGE_IDENTITY     путь к файлу с приватным ключом age (хранится отдельно от сервера, см. docs/project/backup.md)
# Необязательно:
#   RESTORE_FORCE=1         писать в непустую БД: pg_restore --clean --if-exists сначала удалит совпадающие объекты
#
# Целевая БД должна существовать и быть пустой (createdb имя). Это защита от случайной перезаписи рабочей БД.
set -euo pipefail
umask 077

file="${1:-}"
target="${2:-${TARGET_DATABASE_URL:-}}"
[ -n "$file" ] && [ -n "$target" ] || { echo "Использование: restore.sh <файл.dump.enc> <строка подключения к целевой БД>" >&2; exit 2; }
[ -f "$file" ] || { echo "Нет файла: $file" >&2; exit 2; }
: "${BACKUP_AGE_IDENTITY:?BACKUP_AGE_IDENTITY не задан (путь к приватному ключу age)}"
[ -f "$BACKUP_AGE_IDENTITY" ] || { echo "Нет файла ключа: $BACKUP_AGE_IDENTITY" >&2; exit 2; }
for bin in pg_restore psql age; do
  command -v "$bin" >/dev/null || { echo "Не найдена команда $bin." >&2; exit 1; }
done

tables=$(psql --dbname="$target" -Atq -c "select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')")
# --single-transaction: age проверяет файл блоками по 64 КиБ, и при порче в середине начало уже ушло бы в БД.
# В одной транзакции любой сбой откатывает всё, БД остаётся как была (и при RESTORE_FORCE=1 тоже).
restore_args=(--no-owner --no-acl --exit-on-error --single-transaction)
if [ "$tables" != "0" ]; then
  if [ "${RESTORE_FORCE:-}" != "1" ]; then
    echo "Целевая БД не пуста ($tables таблиц). Создайте пустую (createdb) или задайте RESTORE_FORCE=1, чтобы перезаписать." >&2
    exit 1
  fi
  restore_args+=(--clean --if-exists)
fi

# pipefail: если age не расшифровал (чужой ключ, повреждённый файл), скрипт завершится с ошибкой, а транзакция откатится.
age -d -i "$BACKUP_AGE_IDENTITY" "$file" | pg_restore "${restore_args[@]}" --dbname="$target"
echo "Восстановлено из $file"
