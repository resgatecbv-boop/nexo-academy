#!/usr/bin/env bash
# Restauração de um backup gerado por scripts/backup.sh.
# ATENÇÃO: substitui o conteúdo do banco DATABASE_URL e da pasta STORAGE_DIR.
# Uso: DATABASE_URL=... STORAGE_DIR=./storage bash scripts/restore.sh /caminho/nexo-AAAAMMDD-HHMMSS.tar.gz --confirmar
set -euo pipefail
FILE="${1:?informe o arquivo de backup}"
[ "${2:-}" = "--confirmar" ] || { echo "Isto substitui o banco e os arquivos. Rode de novo com --confirmar."; exit 2; }
: "${DATABASE_URL:?defina DATABASE_URL}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
tar -C "$WORK" -xzf "$FILE"
( cd "$WORK" && sha256sum --check --quiet SHA256SUMS ) || { echo "Backup corrompido (soma de verificação não confere)."; exit 1; }
PGURL="${DATABASE_URL%%\?*}"
pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --dbname="$PGURL" "$WORK/banco.dump"
mkdir -p "$STORAGE_DIR"
find "$STORAGE_DIR" -mindepth 1 -delete
tar -C "$STORAGE_DIR" -xf "$WORK/arquivos.tar"
echo "Restaurado a partir de $(cat "$WORK/CRIADO_EM") (UTC)."
