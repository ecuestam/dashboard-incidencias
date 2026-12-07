"""Esquemas de entrada y salida de la API del módulo de IA."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class ResumirRequest(BaseModel):
    """Petición de resumen de un texto de correo."""

    texto: str = Field(
        min_length=1,
        max_length=20000,
        description="Cuerpo del correo que se quiere resumir.",
    )
    modo: Literal["breve", "detallado"] = Field(
        default="breve",
        description=(
            "'breve' produce un resumen de dos o tres frases; "
            "'detallado' añade contexto y próximos pasos."
        ),
    )
    modelo: Optional[str] = Field(
        default=None,
        description="Modelo a utilizar. Si se omite, se usa el configurado.",
    )


class ResumirResponse(BaseModel):
    """Resultado del resumen."""

    resumen: str = Field(description="Resumen legible del texto en castellano.")
    puntos_clave: List[str] = Field(
        default_factory=list,
        description="Ideas principales extraídas del texto.",
    )
    modelo: str = Field(description="Modelo que ha generado el resumen.")
    latencia_ms: int = Field(description="Tiempo de generación en milisegundos.")


class ResumirLoteRequest(BaseModel):
    """Petición de resumen de varios textos."""

    textos: List[str] = Field(min_length=1, max_length=50)
    modo: Literal["breve", "detallado"] = "breve"


class SaludResponse(BaseModel):
    """Estado del módulo y disponibilidad del modelo."""

    estado: str
    modelo: str
    modelo_disponible: bool
    version_ollama: Optional[str] = None
    detalle: Optional[str] = None
