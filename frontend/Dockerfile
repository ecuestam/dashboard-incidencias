# =============================================================================
# Frontend — Cuadro de mando de incidencias (TFG)
#
# Construcción en dos etapas:
#   · builder  -> compila la SPA de Angular
#   · runtime  -> nginx sirve los ficheros estáticos y hace de proxy inverso
#                 hacia el backend (/api) y el módulo de IA (/ia)
#
# nginx resuelve además el enrutamiento del lado del cliente (SPA): toda
# ruta desconocida devuelve index.html.
# =============================================================================

# --- Etapa 1: compilación ---------------------------------------------------
FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

# --- Etapa 2: servidor web --------------------------------------------------
FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist/frontend/browser /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
    CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
