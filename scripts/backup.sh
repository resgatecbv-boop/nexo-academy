#!/usr/bin/env bash
# Backup completo: banco (pg_dump, formato custom) + pasta de arquivos privados.
# Uso: BACKUP_DIR=/caminho DATABASE_URL=... STORAGE_DIR=./storage bash scripts/backup.sh
# Agende diariamente (cron/hospedagem) e copie a pasta para outro local (outro provedor/região).
# Retenção: BACKUP_KEEP (padrão 14 arquivos).
set -euo pipefail
: "${DATABASE_URL:?defina DATABASE_URL}"
: "${BACKUP_DIR:?defina BACKUP_DIR}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
KEEP="${BACKUP_KEEP:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$BACKUP_DIR"
# O Prisma aceita ?schema=public na URL; o pg_dump não.
PGURL="${DATABASE_URL%%\?*}"
pg_dump --format=custom --no-owner --no-privileges --file="$WORK/banco.dump" "$PGURL"
if [ -d "$STORAGE_DIR" ]; then tar -C "$STORAGE_DIR" -cf "$WORK/arquivos.tar" .; else tar -cf "$WORK/arquivos.tar" -T /dev/null; fi
( cd "$WORK" && sha256sum banco.dump arquivos.tar > SHA256SUMS && echo "$STAMP" > CRIADO_EM )
OUT="$BACKUP_DIR/nexo-$STAMP.tar.gz"
tar -C "$WORK" -czf "$OUT.parcial" banco.dump arquivos.tar SHA256SUMS CRIADO_EM
mv "$OUT.parcial" "$OUT"
chmod 600 "$OUT"
# Retenção
ls -1t "$BACKUP_DIR"/nexo-*.tar.gz 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -f
echo "Backup criado: $OUT ($(du -h "$OUT" | cut -f1))"
