#!/usr/bin/env bash
# Локальный Postgres 16 для разработки и тестов (без Docker). Идемпотентен: можно запускать сколько угодно раз.
# Создаёт роль personal_site (пароль `dev` — только для локальной разработки) и базы personal_site, personal_site_test.
set -euo pipefail

VERSION=16
CLUSTER=main
ROLE=personal_site
PASSWORD=dev

as_postgres() {
  if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else sudo -u postgres "$@"; fi
}

status=$(pg_lsclusters --no-header | awk -v v="$VERSION" -v c="$CLUSTER" '$1==v && $2==c {print $4}')
if [ -z "$status" ]; then
  echo "Кластер $VERSION/$CLUSTER не найден (pg_lsclusters)." >&2
  exit 1
fi
if [ "$status" != online ]; then
  if [ "$(id -u)" = 0 ]; then pg_ctlcluster "$VERSION" "$CLUSTER" start; else sudo pg_ctlcluster "$VERSION" "$CLUSTER" start; fi
fi

port=$(pg_lsclusters --no-header | awk -v v="$VERSION" -v c="$CLUSTER" '$1==v && $2==c {print $3}')

as_postgres psql -p "$port" -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$ROLE') THEN
    CREATE ROLE $ROLE LOGIN CREATEDB PASSWORD '$PASSWORD';
  END IF;
END
\$\$;
-- CREATEDB: репетиция восстановления бэкапа (tests/integration/backup.test.ts) создаёт временную БД.
ALTER ROLE $ROLE CREATEDB;
SELECT 'CREATE DATABASE personal_site OWNER $ROLE'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'personal_site') \gexec
SELECT 'CREATE DATABASE personal_site_test OWNER $ROLE'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'personal_site_test') \gexec
SQL

echo "Готово. Postgres $VERSION/$CLUSTER на порту $port."
echo "DATABASE_URL=postgres://$ROLE:$PASSWORD@localhost:$port/personal_site"
echo "DATABASE_URL_TEST=postgres://$ROLE:$PASSWORD@localhost:$port/personal_site_test"
