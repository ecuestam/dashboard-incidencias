#!/usr/bin/env bash
# =============================================================================
# Arranque del módulo de IA.
#
# 1. Levanta el servidor de Ollama.
# 2. Comprueba que el modelo esté descargado (y lo descarga si falta).
# 3. Levanta la fachada HTTP (FastAPI / uvicorn) sobre el puerto 8000.
#
# El proceso termina si cualquiera de los dos componentes deja de estar
# vivo, de forma que Docker reinicie el contenedor completo.
# =============================================================================
set -euo pipefail

MODELO="${MODELO:-gemma2:2b}"
OLLAMA_HOST="${OLLAMA_HOST:-0.0.0.0:11434}"
OLLAMA_MODELS="${OLLAMA_MODELS:-/opt/ollama/models}"
API_HOST="${API_HOST:-0.0.0.0}"
API_PORT="${API_PORT:-8000}"

log() { echo "[modulo_ia] $*"; }

cleanup() {
    log "Cerrando el módulo de IA…"
    [ -n "${PID_OLLAMA:-}" ] && kill "${PID_OLLAMA}" 2>/dev/null || true
    [ -n "${PID_API:-}" ] && kill "${PID_API}" 2>/dev/null || true
    wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# --- 1. Servidor de Ollama --------------------------------------------------
log "Arrancando el servidor de Ollama (modelos en ${OLLAMA_MODELS})…"
ollama serve &
PID_OLLAMA=$!

log "Esperando a que Ollama esté disponible…"
for i in $(seq 1 60); do
    if ollama list > /dev/null 2>&1; then
        log "Ollama disponible tras ${i}s."
        break
    fi
    if [ "${i}" -eq 60 ]; then
        log "ERROR: Ollama no ha arrancado en el tiempo previsto."
        exit 1
    fi
    sleep 1
done

# --- 2. Modelo --------------------------------------------------------------
if ollama list 2>/dev/null | grep -q "^${MODELO%%:*}"; then
    log "El modelo ${MODELO} ya está descargado."
else
    log "Descargando el modelo ${MODELO} (puede tardar unos minutos)…"
    ollama pull "${MODELO}"
fi

log "Modelos disponibles:"
ollama list

# --- 3. Fachada HTTP --------------------------------------------------------
log "Arrancando la API HTTP en ${API_HOST}:${API_PORT}…"
uvicorn app.main:app --host "${API_HOST}" --port "${API_PORT}" --log-level info &
PID_API=$!

# Si cualquiera de los dos procesos muere, se cierra el contenedor.
wait -n "${PID_OLLAMA}" "${PID_API}" 2>/dev/null || true
log "Uno de los componentes ha terminado; se detiene el módulo."
