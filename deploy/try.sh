#!/usr/bin/env bash
# Пробная копия сайта на своём компьютере: http://localhost:8088. Систему не меняет, с Vercel и сервером не связана.
#   sudo bash deploy/try.sh          собрать и запустить
#   sudo bash deploy/try.sh stop     остановить, данные останутся
#   sudo bash deploy/try.sh logs     что пишет сайт
#   sudo bash deploy/try.sh clean    удалить копию вместе с данными
set -euo pipefail
cd "$(dirname "$0")"
export APP_IMAGE=personal-site:try
dc() { docker compose -p site-try --env-file .env.try -f compose.yml -f compose.try.yml "$@"; }

cmd=${1:-start}
if [ "$cmd" != start ] && [ ! -f .env.try ]; then echo "Пробной копии нет."; exit 0; fi
case "$cmd" in
  start) ;;
  stop) dc stop; exit ;;
  logs) dc logs --tail 50 app; exit ;;
  clean) dc down -v; rm .env.try; echo "Пробная копия удалена."; exit ;;
  *) echo "Не знаю команду «$cmd». Есть: stop, logs, clean." >&2; exit 2 ;;
esac

if [ ! -f .env.try ]; then
  umask 077
  cat > .env.try <<ENV
SITE_ADDRESS=:80
BETTER_AUTH_URL=http://localhost:8088
OWNER_EMAIL=test@example.com
NEXT_PUBLIC_TG_USERNAME=your_username
POSTGRES_PASSWORD=$(openssl rand -hex 24)
CRON_SECRET=$(openssl rand -hex 24)
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
DOCS_KEK=$(openssl rand -base64 32)
ENV
fi
echo "Собираю сайт. В первый раз это несколько минут."
dc build app
dc up -d --wait db
dc run --rm --no-deps -T app sh -c 'node scripts/migrate.ts && node scripts/seed-works.ts'
dc up -d --wait app
dc exec -T app node -e "fetch('http://127.0.0.1:3000/api/cron/refresh',{method:'POST',headers:{authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>{if(!r.ok)throw r.status})"
printf '\nСайт: http://localhost:8088\n'
if [ "$(dc exec -T db psql -U personal_site -Atc 'select count(*) from "user"')" = 0 ]; then
  printf 'Для кабинета (почта test@example.com) придумайте пароль и добавьте код в приложение-аутентификатор.\nНе нужен кабинет — нажмите Ctrl+C, сайт продолжит работать.\n\n'
  dc exec app node scripts/owner-create.ts
fi
