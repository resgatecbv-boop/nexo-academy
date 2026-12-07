#!/bin/sh
# Inicialização do ambiente on-line de demonstração (Dockerfile.demo / render.yaml).
# Aplica as migrações, cria cargos/empresa/administrador, a demonstração de Segurança do Trabalho
# (sem apagar o que já foi testado) e sobe o servidor.
set -e
export APP_URL="${APP_URL:-$RENDER_EXTERNAL_URL}"
npx prisma migrate deploy
npx tsx --tsconfig tsconfig.json prisma/seed.ts
npx tsx --tsconfig tsconfig.json scripts/demo-vendas/seed.ts --manter
cd .next/standalone
exec node server.js
