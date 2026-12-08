#!/usr/bin/env bash
# Comandos do dia a dia no servidor. Rode dentro da pasta do projeto: bash deploy/nexo.sh <comando>
#   preparar-servidor   instala Docker e libera as portas 22/80/443 (Ubuntu, como root; uma vez só)
#   configurar          cria o .env.producao com senhas e chaves geradas na hora (uma vez só)
#   subir               constrói as imagens e sobe tudo (banco, migrações, aplicação, worker, HTTPS)
#   criar-dono          cria os cargos, a empresa inicial e o Proprietário (usa SEED_OWNER_* do .env.producao)
#   atualizar           baixa a versão nova do GitHub e reinicia
#   status | logs       situação dos serviços / últimas linhas de log
#   verificar           confere a configuração de produção
#   backup              gera um backup agora (banco + arquivos)
#   backup-diario       agenda o backup todo dia às 03:00
#   backups             lista os backups guardados no servidor
#   restaurar ARQUIVO   volta o banco e os arquivos para um backup (pede confirmação)
set -euo pipefail
cd "$(dirname "$0")/.."
ENV=.env.producao
dc() { docker compose --env-file "$ENV" "$@"; }
need_env() { [ -f "$ENV" ] || { echo "Falta o $ENV. Rode primeiro: bash deploy/nexo.sh configurar"; exit 1; }; }

case "${1:-}" in
  preparar-servidor)
    [ "$(id -u)" = 0 ] || { echo "Rode como root (sudo)."; exit 1; }
    command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
    if command -v ufw >/dev/null; then ufw allow 22/tcp; ufw allow 80/tcp; ufw allow 443/tcp; ufw allow 443/udp; ufw --force enable; fi
    echo "Servidor pronto. Próximo passo: bash deploy/nexo.sh configurar" ;;

  configurar)
    [ -f "$ENV" ] && { echo "$ENV já existe. Edite-o com: nano $ENV"; exit 1; }
    read -rp "Endereço da plataforma [academia.resgateecombate.com.br]: " DOMAIN; DOMAIN="${DOMAIN:-academia.resgateecombate.com.br}"
    read -rp "Seu e-mail (avisos do certificado HTTPS e login do Proprietário): " EMAIL
    read -rp "Seu nome: " NAME
    while :; do read -rsp "Senha do Proprietário (mín. 10 caracteres): " PASS; echo; [ "${#PASS}" -ge 10 ] && break; echo "Muito curta."; done
    PG="$(openssl rand -hex 24)"; KEY="$(openssl rand -base64 32)"
    umask 077
    sed -e "s|__DOMAIN__|$DOMAIN|g" -e "s|__EMAIL__|$EMAIL|g" -e "s|__PG__|$PG|g" -e "s|__KEY__|$KEY|g" deploy/env.producao.modelo > "$ENV"
    { echo "SEED_OWNER_EMAIL=\"$EMAIL\""; printf 'SEED_OWNER_NAME="%s"\n' "$NAME"; printf "SEED_OWNER_PASSWORD='%s'\n" "${PASS//\'/}"; } >> "$ENV"
    echo "Criado $ENV (só o root lê). Guarde uma cópia da APP_ENCRYPTION_KEY em local seguro: sem ela, o MFA não pode ser lido."
    echo "Próximo passo: bash deploy/nexo.sh subir" ;;

  subir) need_env; dc up -d --build; dc ps ;;
  criar-dono) need_env; dc run --rm worker npx tsx prisma/seed.ts
    echo "Depois do primeiro acesso, apague as linhas SEED_OWNER_PASSWORD do $ENV e rode: bash deploy/nexo.sh subir" ;;
  atualizar) need_env; git pull --ff-only; dc up -d --build; docker image prune -f >/dev/null; dc ps ;;
  status) need_env; dc ps ;;
  logs) need_env; dc logs --tail=200 "${2:-app}" ;;
  verificar) need_env; dc run --rm worker npx tsx scripts/check-config.ts ;;
  backup) need_env; dc run --rm worker bash scripts/backup.sh ;;
  backup-diario)
    LINE="0 3 * * * cd $(pwd) && bash deploy/nexo.sh backup >> /var/log/nexo-backup.log 2>&1"
    ( crontab -l 2>/dev/null | grep -v 'deploy/nexo.sh backup'; echo "$LINE" ) | crontab -
    echo "Backup agendado para 03:00 (horário do servidor). Lembre de copiar os backups para fora do servidor." ;;
  backups) need_env; dc run --rm --no-deps worker bash -c 'ls -lh /data/backups' ;;
  restaurar)
    need_env; F="${2:?informe o nome do arquivo (veja: bash deploy/nexo.sh backups)}"; F="$(basename "$F")"
    read -rp "Isto APAGA os dados atuais e volta para $F. Digite RESTAURAR para continuar: " OK
    [ "$OK" = "RESTAURAR" ] || { echo "Cancelado."; exit 1; }
    # Confere o arquivo antes de parar o site; o site volta a subir mesmo se a restauração falhar.
    dc run --rm --no-deps worker bash -c 'cd "$(mktemp -d)" && tar -xzf "$0" && sha256sum --check --quiet SHA256SUMS' "/data/backups/$F" \
      || { echo "Arquivo não encontrado ou corrompido. Nada foi alterado."; exit 1; }
    trap 'dc up -d app worker; dc ps' EXIT
    dc stop app worker
    dc run --rm worker bash scripts/restore.sh "/data/backups/$F" --confirmar ;;
  *) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
