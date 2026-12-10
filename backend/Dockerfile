# =============================================================================
# Backend — Cuadro de mando de incidencias
#
# Construcción en dos etapas:
#   · builder  -> compila el TypeScript a JavaScript
#   · runtime  -> sólo el código compilado y las dependencias de producción
#
# La imagen base es `node:22-bookworm-slim` (glibc) para que `better-sqlite3`
# use sus binarios precompilados sin necesidad de toolchain de compilación.
# =============================================================================

# --- Etapa 1: compilación ---------------------------------------------------
FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# --- Etapa 2: ejecución -----------------------------------------------------
FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DB_PATH=/app/data/tfg.db \
    MAIL_MOCK_FIXTURES=/app/src/mocks/emails/credenciales.json

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

COPY --from=builder /app/dist ./dist
# El proveedor de correo simulado lee sus fixtures del disco.
COPY src/mocks ./src/mocks
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# El fichero SQLite se guarda en un volumen para conservar los datos.
RUN mkdir -p /app/data && chown -R node:node /app
VOLUME ["/app/data"]

USER node
EXPOSE 3000

# El entrypoint resume el corpus con el módulo de IA antes de escuchar.
# En CPU eso puede llevar más de diez minutos; el periodo de gracia evita
# que Docker marque el contenedor unhealthy a mitad de la carga.
HEALTHCHECK --interval=15s --timeout=5s --start-period=1200s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:3000/api/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
