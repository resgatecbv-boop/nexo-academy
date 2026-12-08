# syntax=docker/dockerfile:1
# Imagens de produção: "app" (servidor web) e "worker" (fila de mídia, avisos, faturas e migrações).

FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts
RUN npm ci

FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build

# ───────────── servidor web
FROM base AS app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd --system nexo && useradd --system --gid nexo --home /app nexo
COPY --from=build --chown=nexo:nexo /app/.next/standalone ./
COPY --from=build --chown=nexo:nexo /app/.next/static ./.next/static
COPY --from=build --chown=nexo:nexo /app/public ./public
RUN mkdir -p /data/storage && chown nexo:nexo /data/storage
ENV STORAGE_DIR=/data/storage
USER nexo
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/saude').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

# ───────────── worker (conversão de PowerPoint/PDF/vídeo exige LibreOffice, Poppler e FFmpeg)
FROM build AS worker
ENV NODE_ENV=production STORAGE_DIR=/data/storage
# O banco roda em postgres:16; o Debian bookworm só traz o cliente 15, e o pg_dump 15 se recusa a copiar
# um servidor 16. Por isso o cliente 16 vem do repositório oficial do PostgreSQL (apt.postgresql.org).
RUN apt-get update && apt-get install -y --no-install-recommends curl gnupg \
  && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/pgdg.gpg \
  && echo "deb [signed-by=/usr/share/keyrings/pgdg.gpg] http://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update && apt-get install -y --no-install-recommends libreoffice-impress libreoffice-writer poppler-utils ffmpeg postgresql-client-16 fonts-dejavu fonts-liberation \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --system nexo && useradd --system --gid nexo --home /app nexo \
  && mkdir -p /data/storage /data/backups && chown -R nexo:nexo /data /app
USER nexo
CMD ["npx", "tsx", "--tsconfig", "tsconfig.json", "scripts/worker.ts"]
