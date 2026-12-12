# =============================================================================
# Módulo de IA — Cuadro de mando de incidencias
#
# Imagen autocontenida que empaqueta:
#   · el servidor de Ollama
#   · el modelo gemma2:2b (descargado durante la construcción)
#   · una fachada HTTP mínima (FastAPI) que expone /health y /resumir
#
# Decisiones de diseño:
#   · Una sola imagen en lugar de dos servicios: reduce la coordinación y
#     hace que `docker compose up` sea suficiente para tener el módulo en
#     marcha.
#   · El modelo se descarga en tiempo de construcción: el arranque posterior
#     no depende de la red y la versión del modelo queda fijada y
#     reproducible.
#   · Python en un entorno virtual propio (/opt/venv) para no contaminar el
#     sistema de la imagen base con paquetes de Python.
# =============================================================================

# --- Etapa 1: servidor de Ollama + entorno Python ---------------------------
FROM ollama/ollama:latest

USER root

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        python3 \
        python3-venv \
        ca-certificates \
        curl \
    && rm -rf /var/lib/apt/lists/*

# Entorno virtual aislado para la fachada HTTP.
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

# --- Código de la aplicación ------------------------------------------------
WORKDIR /app
COPY app ./app
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

# --- Descarga del modelo en tiempo de construcción --------------------------
# Se arranca Ollama en segundo plano, se espera a que esté disponible, se
# descarga el modelo en el directorio persistente y se detiene el servidor.
#
# El identificador del proceso se captura con `$!` y se termina de forma
# explícita: `pkill -f "ollama serve"` coincidiría con la propia línea de
# comandos del shell de construcción y abortaría la compilación.
ENV OLLAMA_MODELS=/opt/ollama/models
RUN set -eux; \
    mkdir -p "${OLLAMA_MODELS}"; \
    ollama serve > /tmp/ollama-build.log 2>&1 & \
    OLLAMA_PID=$!; \
    for i in $(seq 1 60); do \
        if ollama list > /dev/null 2>&1; then break; fi; \
        echo "Esperando a Ollama (${i}s)..."; \
        sleep 1; \
    done; \
    ollama pull "${MODELO:-gemma2:2b}"; \
    ollama list; \
    du -sh "${OLLAMA_MODELS}"; \
    kill "${OLLAMA_PID}" 2>/dev/null || true

# --- Arranque ---------------------------------------------------------------
ENV OLLAMA_HOST=0.0.0.0:11434 \
    MODELO=gemma2:2b \
    API_HOST=0.0.0.0 \
    API_PORT=8000 \
    PATH="/opt/venv/bin:${PATH}"

EXPOSE 8000

# Comprobación de disponibilidad de la fachada HTTP.
HEALTHCHECK --interval=15s --timeout=5s --start-period=90s --retries=5 \
    CMD curl -fsS http://127.0.0.1:8000/health || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
