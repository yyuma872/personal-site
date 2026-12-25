#!/usr/bin/env bash
# Выбрать, как сайт открывается: домашняя сеть, Cloudflare Tunnel или напрямую. Запуск: sudo bash deploy/connect.sh
# Можно запускать сколько угодно раз. Данные не трогает, меняет только строки входа в deploy/.env и перезапускает сайт.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Нет deploy/.env. Сначала: sudo bash deploy/setup.sh" >&2; exit 1; }

# Значение идёт через окружение: аргументы команд видны в списке процессов.
put() {
  local tmp; tmp=$(umask 077; mktemp ./.env.XXXXXX)
  KEY=$1 VALUE=$2 awk 'index($0, ENVIRON["KEY"] "=") == 1 { print ENVIRON["KEY"] "=" ENVIRON["VALUE"]; seen = 1; next } { print } END { if (!seen) print ENVIRON["KEY"] "=" ENVIRON["VALUE"] }' .env > "$tmp"
  mv "$tmp" .env
}

mode=direct proxy=nginx token=
read -rp "Домен сайта, например site.example (Enter, если пока пробуем в домашней сети): " domain
domain=${domain#http://}; domain=${domain#https://}; domain=${domain%%/*}; domain=${domain,,}
if [ -z "$domain" ]; then
  address=:80 url=http://$(hostname -I | awk '{print $1}')
else
  [[ "$domain" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z0-9-]{2,}$ ]] || { echo "«$domain» не похоже на домен. Русские домены пишите в виде xn--…" >&2; exit 1; }
  address=$domain url=https://$domain
  read -rp "Подключить через Cloudflare Tunnel? Не нужен «белый» IP, есть защита от атак. [да/нет]: " answer
  case "${answer,,}" in
    да | д | yes | y)
      echo "Вставьте команду установки или токен из Cloudflare: Networking → Tunnels → ваш туннель. Ввод не виден."
      read -rsp "Токен: " pasted; echo
      token=$(grep -oE 'eyJ[A-Za-z0-9_=-]{40,}' <<< "$pasted" | head -1 || true)
      [ -n "$token" ] || { echo "Токена в этом тексте нет: он длинный и начинается с eyJ. Ничего не изменено." >&2; exit 1; }
      mode=tunnel proxy=cloudflare ;;
    нет | н | no | n) ;;
    *) echo "Ответьте «да» или «нет». Ничего не изменено." >&2; exit 1 ;;
  esac
fi

put SITE_ADDRESS "$address"
put BETTER_AUTH_URL "$url"
put TRUSTED_PROXY "$proxy"
put TUNNEL_TOKEN "$token"
put COMPOSE_PROFILES "$mode"
if command -v ufw >/dev/null; then
  if [ "$mode" = tunnel ]; then ufw delete allow 80/tcp; ufw delete allow 443; else ufw allow 80/tcp; ufw allow 443; fi >/dev/null 2>&1 || true
fi
if [ "${1:-}" = "--only-ask" ]; then exit 0; fi
# --build: адрес сайта вписывается в страницы при сборке.
bash update.sh --build
