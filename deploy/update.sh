#!/usr/bin/env bash
# Обновить сайт на своём сервере. Запуск: sudo bash deploy/update.sh
#   --build   собрать сайт прямо здесь, даже если на GitHub есть готовый образ
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Нет deploy/.env. Сначала: sudo bash deploy/setup.sh" >&2; exit 1; }
dc() { docker compose "$@"; }
if [ -d ../.git ]; then git -C .. pull -q --ff-only; fi

# Готовый образ собирает GitHub (.github/workflows/image.yml). Нет его или указан --build — собираем здесь, это несколько минут.
if [ "${1:-}" = "--build" ] || ! dc pull -q app 2>/dev/null; then
  echo "Собираю сайт на этом компьютере, подождите…"
  GIT_SHA=$(git rev-parse HEAD 2>/dev/null || true) dc build app
fi
dc build -q jobs
dc up -d --wait db
# Копия перед миграцией, если ключ для копий задан. Не получилась — не продолжаем.
if grep -q '^BACKUP_AGE_RECIPIENT=age1' .env; then dc run --rm --no-deps -T jobs bash /opt/backup.sh; fi
dc run --rm --no-deps -T app sh -c 'node scripts/migrate.ts && node scripts/seed-works.ts'
dc up -d --wait --remove-orphans
dc exec -T app node -e "fetch('http://127.0.0.1:3000/api/cron/refresh',{method:'POST',headers:{authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>{if(!r.ok)throw r.status})"
docker image prune -f >/dev/null
echo "Готово: $(grep '^BETTER_AUTH_URL=' .env | cut -d= -f2-)"
