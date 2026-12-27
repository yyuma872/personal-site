#!/usr/bin/env bash
# Ставит приложение текущему пользователю, без sudo. Запуск ещё раз обновляет. Удаление: install.sh remove
set -euo pipefail
cd "$(dirname "$0")"
data=${XDG_DATA_HOME:-$HOME/.local/share}
bin=$HOME/.local/bin/deploy-dashboard
entry=$data/applications/deploy-dashboard.desktop
icon=$data/icons/hicolor/256x256/apps/deploy-dashboard.png

if [ "${1:-}" = remove ]; then
  rm -f "$bin" "$entry" "$icon"
  echo "Удалено. Адрес сайта и вход остались в ~/.config/deploy-dashboard"
  exit
fi
# Рядом со скриптом в архиве или в target после сборки из исходников.
from=deploy-dashboard; [ -f "$from" ] || from=../target/release/deploy-dashboard
picture=icon.png; [ -f "$picture" ] || picture=../assets/icon.png
[ -f "$from" ] || { echo "Нет готовой программы. Соберите: cargo build --release" >&2; exit 1; }
install -Dm755 "$from" "$bin"
install -Dm644 "$picture" "$icon"
install -Dm644 deploy-dashboard.desktop "$entry"
# Полный путь: ~/.local/bin не у всех есть в PATH.
sed -i "s|^Exec=.*|Exec=\"$bin\"|" "$entry"
echo "Готово. «DEPLOY» появился в меню приложений. Или запустите: $bin"
