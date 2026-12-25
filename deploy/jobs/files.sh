#!/usr/bin/env bash
# Копия файлов кабинета. Документы и так зашифрованы (DOCS_KEK). Удалённые и заменённые лежат ещё BACKUP_KEEP_DAYS дней.
set -euo pipefail
umask 077
removed=/backups/files-removed
mkdir -p /backups/files "$removed"
rsync -a --delete --backup --backup-dir="$removed/$(date -u +%Y%m%d)" /data/files/ /backups/files/
oldest=$(date -u -d "@$(($(date +%s) - ${BACKUP_KEEP_DAYS:-30} * 86400))" +%Y%m%d)
for dir in "$removed"/*/; do
  day=$(basename "$dir")
  if [[ "$day" =~ ^[0-9]{8}$ && "$day" < "$oldest" ]]; then rm -r "$dir"; fi
done
echo "Файлы скопированы: $(find /backups/files -type f | wc -l)"
