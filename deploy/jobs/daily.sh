#!/bin/sh
# Ежедневная задача сайта. Секрет идёт через stdin: аргументы команды видны в списке процессов.
printf 'header = "Authorization: Bearer %s"\n' "$CRON_SECRET" |
  curl -fsS -m 120 -K - http://app:3000/api/cron/daily && echo
