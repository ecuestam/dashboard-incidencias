"""Configuración del módulo de IA, leída de variables de entorno."""

from __future__ import annotations

import os


def _int(nombre: str, por_defecto: int) -> int:
    try:
        return int(os.getenv(nombre, str(por_defecto)))
    except ValueError:
        return por_defecto


# --- Servidor Ollama -------------------------------------------------------
# Dentro del contenedor, Ollama escucha en el bucle local; fuera de él, el
# servicio se expone en el puerto 11434.
OLLAMA_HOST: str = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434")
OLLAMA_TIMEOUT_S: int = _int("OLLAMA_TIMEOUT_S", 120)

# --- Modelo ----------------------------------------------------------------
MODELO: str = os.getenv("MODELO", "gemma2:2b")
MAX_CARACTERES: int = _int("MAX_CARACTERES", 4000)
MAX_PUNTOS_CLAVE: int = _int("MAX_PUNTOS_CLAVE", 5)

# --- API -------------------------------------------------------------------
API_HOST: str = os.getenv("API_HOST", "0.0.0.0")
API_PORT: int = _int("API_PORT", 8000)
