#!/usr/bin/env bash
# =============================================================================
# Arranque del backend en Docker.
#
# 1. Aplica el esquema SQLite (idempotente).
# 2. Siembra los datos de referencia: estados, proyectos y usuarios.
# 3. Carga el corpus de correos simulados si la base de datos está vacía.
# 4. Levanta la API REST.
# =============================================================================
set -euo pipefail

log() { echo "[backend] $*"; }

# --- Espera al módulo de IA (opcional) ------------------------------------
# El módulo de IA es un servicio opcional: si no está disponible, el sistema
# sigue funcionando y los mensajes se guardan sin resumen. Se espera para
# evitar dozens de llamadas fallidas durante la carga inicial.
if [ "${ESPERAR_MODULO_IA:-true}" = "true" ] && [ "${IA_ENABLED:-true}" = "true" ]; then
    MODULO_IA_URL="${MODULO_IA_URL:-http://modulo_ia:8000}"
    log "Esperando al módulo de IA (${MODULO_IA_URL})…"
    for i in $(seq 1 60); do
        if node -e "fetch('${MODULO_IA_URL}/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
            log "Módulo de IA disponible tras ${i} intento(s)."
            break
        fi
        if [ "${i}" -eq 60 ]; then
            log "El módulo de IA no responde; se continúa sin resúmenes (degradación elegante)."
        fi
        sleep 2
    done
fi

log "Aplicando el esquema de la base de datos…"
node dist/db/migrate.js

log "Sembrando los datos de referencia…"
node dist/db/seed.js

if [ "${CARGAR_DEMO:-true}" = "true" ]; then
    log "Cargando el corpus de correos simulados…"
    node dist/db/ingesta-demo.js || log "Aviso: no se ha podido cargar el corpus de demostración."
fi
log "Arrancando la API REST en ${HOST:-0.0.0.0}:${PORT:-3000}…"
exec node dist/index.js
