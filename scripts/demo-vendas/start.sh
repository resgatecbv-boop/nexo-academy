#!/bin/sh
# Inicialização do ambiente on-line de demonstração (Dockerfile.demo / render.yaml).
# Aplica as migrações, cria cargos/empresa/administrador, a demonstração de Segurança do Trabalho
# (sem apagar o que já foi testado) e sobe o servidor.
#
# Sem DATABASE_URL, sobe um PostgreSQL dentro do próprio contêiner. O Render só permite um banco
# gratuito por conta; assim a demonstração não depende dele. Os dados voltam ao estado de
# demonstração sempre que o site reinicia ou "acorda" (as fotos e cadastros de teste são recriados).
set -e
export APP_URL="${APP_URL:-$RENDER_EXTERNAL_URL}"

if [ -z "$DATABASE_URL" ]; then
  PGBIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -n 1)"
  PGDATA_DIR=/var/lib/nexo-pg
  if [ ! -s "$PGDATA_DIR/PG_VERSION" ]; then
    mkdir -p "$PGDATA_DIR"
    chown postgres:postgres "$PGDATA_DIR"
    su postgres -s /bin/sh -c "$PGBIN/initdb -D $PGDATA_DIR -U nexo --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null"
  fi
  mkdir -p /var/run/postgresql && chown postgres:postgres /var/run/postgresql
  rm -f "$PGDATA_DIR/postmaster.pid" # sobra de um desligamento brusco (nada mais roda aqui)
  # Configuração enxuta: o plano gratuito tem 512 MB de memória para tudo.
  su postgres -s /bin/sh -c "$PGBIN/pg_ctl -D $PGDATA_DIR -w -l $PGDATA_DIR/log.txt \
    -o '-c listen_addresses=127.0.0.1 -c shared_buffers=16MB -c max_connections=20 -c work_mem=2MB -c maintenance_work_mem=16MB' start"
  su postgres -s /bin/sh -c "$PGBIN/psql -h 127.0.0.1 -U nexo -d postgres -tAc \"SELECT 1 FROM pg_database WHERE datname='nexo'\"" | grep -q 1 \
    || su postgres -s /bin/sh -c "$PGBIN/createdb -h 127.0.0.1 -U nexo nexo"
  export DATABASE_URL="postgresql://nexo@127.0.0.1:5432/nexo"
fi

npx prisma migrate deploy
npx tsx --tsconfig tsconfig.json prisma/seed.ts
npx tsx --tsconfig tsconfig.json scripts/demo-vendas/seed.ts --manter
cd .next/standalone
exec node server.js
