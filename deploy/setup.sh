#!/usr/bin/env bash
# Первая установка на чистый Ubuntu Server 24.04 или 26.04. Запуск: sudo bash deploy/setup.sh
# Повторный запуск безопасен: готовое не трогает, deploy/.env не перезаписывает.
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Запустите с sudo: sudo bash deploy/setup.sh" >&2; exit 1; }
. /etc/os-release
[ "$ID" = ubuntu ] || { echo "Скрипт рассчитан на Ubuntu Server, а здесь ${PRETTY_NAME:-другая система}." >&2; exit 1; }
step() { printf '\n== %s\n' "$1"; }

step "Обновления и защита"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl ufw unattended-upgrades
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
ufw allow 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443 >/dev/null
ufw --force enable >/dev/null

# Файл подкачки, если памяти меньше 6 ГБ: редкий всплеск не должен останавливать базу.
if [ "$(awk '/MemTotal/{print $2}' /proc/meminfo)" -lt 6000000 ] && [ ! -f /swapfile ] && [ -z "$(swapon --show --noheadings)" ]; then
  step "Файл подкачки 4 ГБ"
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Ноутбук: не засыпать с закрытой крышкой и не держать батарею на 100%.
if compgen -G '/sys/class/power_supply/BAT*' >/dev/null; then
  step "Настройки ноутбука"
  mkdir -p /etc/systemd/logind.conf.d
  printf '[Login]\nHandleLidSwitch=ignore\nHandleLidSwitchExternalPower=ignore\nHandleLidSwitchDocked=ignore\n' > /etc/systemd/logind.conf.d/lid.conf
  limit=$(compgen -G '/sys/class/power_supply/BAT*/charge_control_end_threshold' | head -1 || true)
  if [ -n "$limit" ]; then
    echo "w $limit - - - - 80" > /etc/tmpfiles.d/battery.conf
    systemd-tmpfiles --create /etc/tmpfiles.d/battery.conf && echo "Заряд ограничен до 80%."
  else
    echo "Ограничить заряд этот ноутбук не умеет: иногда проверяйте, не вздулась ли батарея."
  fi
  echo "Настройка крышки подействует после перезагрузки."
fi

if ! docker compose version >/dev/null 2>&1; then
  step "Docker"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  printf 'Types: deb\nURIs: https://download.docker.com/linux/ubuntu\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' \
    "${UBUNTU_CODENAME:-$VERSION_CODENAME}" "$(dpkg --print-architecture)" > /etc/apt/sources.list.d/docker.sources
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
fi

if [ ! -f .env ]; then
  step "Настройки сайта"
  read -rp "Домен сайта (Enter, если пока пробуем в домашней сети): " domain
  if [ -n "$domain" ]; then address=$domain url=https://$domain; else address=:80 url=http://$(hostname -I | awk '{print $1}'); fi
  read -rp "Почта для входа в кабинет: " email
  [[ "$email" == *@*.* ]] || { echo "Это не похоже на почту. Запустите скрипт ещё раз." >&2; exit 1; }
  read -rp "Ваш username в Telegram, без @: " tg
  docker build -q -t personal-site-jobs jobs >/dev/null
  key=$(docker run --rm personal-site-jobs age-keygen 2>/dev/null)
  umask 077
  tmp=$(mktemp ./.env.XXXXXX)
  while IFS= read -r line; do
    case "$line" in
      SITE_ADDRESS=) line+=$address ;;
      BETTER_AUTH_URL=) line+=$url ;;
      OWNER_EMAIL=) line+=$email ;;
      NEXT_PUBLIC_TG_USERNAME=) line+=${tg#@} ;;
      POSTGRES_PASSWORD= | CRON_SECRET= | TELEGRAM_WEBHOOK_SECRET=) line+=$(openssl rand -hex 24) ;;
      BETTER_AUTH_SECRET= | DOCS_KEK=) line+=$(openssl rand -base64 32) ;;
      BACKUP_AGE_RECIPIENT=) line+=$(grep -o 'age1[a-z0-9]*' <<< "$key" | head -1) ;;
    esac
    printf '%s\n' "$line"
  done < env.example > "$tmp"
  mv "$tmp" .env
  printf '\nСохраните в менеджере паролей и на бумаге. Ключ копий показывается один раз и на сервере не остаётся:\n\n'
  grep -E '^(DOCS_KEK|BETTER_AUTH_SECRET)=' .env
  printf 'Ключ копий: %s\n\n' "$(grep '^AGE-SECRET-KEY' <<< "$key")"
  read -rp "Когда сохраните, нажмите Enter. "
fi

step "Запуск сайта"
bash update.sh "$@"
if [ "$(docker compose exec -T db psql -U personal_site -Atc 'select count(*) from "user"')" = 0 ]; then
  step "Вход в кабинет: придумайте пароль и добавьте код в приложение-аутентификатор"
  docker compose exec app node scripts/owner-create.ts
fi
