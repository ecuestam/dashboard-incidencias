"""Punto de entrada de la API del módulo de IA.

Arranca la fachada HTTP sobre FastAPI. El servidor de Ollama se lanza por
separado (entrypoint.sh) y es este proceso quien consume sus modelos.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from . import __version__, config
from .ollama_client import ErrorModuloIA, OllamaClient
from .schemas import ResumirLoteRequest, ResumirRequest, ResumirResponse, SaludResponse

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] %(levelname)-5s %(name)s: %(message)s",
)
logger = logging.getLogger("modulo_ia")

app = FastAPI(
    title="Módulo IA · Cuadro de mando de incidencias",
    description=(
        "Servicio de resumen de correos mediante un modelo de lenguaje local "
        "(Ollama + gemma2:2b)."
    ),
    version=__version__,
)

# El backend es el único cliente real; CORS se deja abierto para facilitar
# las pruebas desde el navegador durante el desarrollo.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

cliente = OllamaClient()


@app.get("/health", response_model=SaludResponse, summary="Estado del módulo")
def health() -> dict:
    """Informa del estado del servidor de Ollama y de la disponibilidad del modelo."""
    return cliente.salud()


@app.post("/resumir", response_model=ResumirResponse, summary="Resumir un texto")
def resumir(peticion: ResumirRequest) -> dict:
    """Genera un resumen legible y una lista de puntos clave del texto."""
    if peticion.modelo:
        cliente.modelo = peticion.modelo

    try:
        return cliente.resumir(peticion.texto, peticion.modo)
    except ErrorModuloIA as exc:
        logger.warning("No se ha podido resumir el texto: %s", exc)
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/resumir-lote", summary="Resumir varios textos")
def resumir_lote(peticion: ResumirLoteRequest) -> dict:
    """Resume una lista de textos. Los fallos parciales no interrumpen el lote."""
    resultados = []
    for indice, texto in enumerate(peticion.textos):
        try:
            resultado = cliente.resumir(texto, peticion.modo)
            resultados.append({"indice": indice, "estado": "ok", **resultado})
        except ErrorModuloIA as exc:
            resultados.append(
                {"indice": indice, "estado": "error", "detalle": str(exc)}
            )

    return {
        "total": len(peticion.textos),
        "correctos": sum(1 for r in resultados if r["estado"] == "ok"),
        "resultados": resultados,
    }


@app.get("/", include_in_schema=False)
def raiz() -> dict:
    return {
        "servicio": "modulo_ia",
        "version": __version__,
        "modelo": config.MODELO,
        "endpoints": ["/health", "/resumir", "/resumir-lote", "/docs"],
    }
