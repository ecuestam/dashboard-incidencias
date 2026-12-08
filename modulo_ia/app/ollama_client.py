"""Cliente HTTP del servidor de Ollama.

Se implementa con `httpx` (cliente síncrono) para no depender del SDK oficial
y mantener el número de dependencias mínimo dentro del contenedor.
"""

from __future__ import annotations

import json
import logging
import time
from typing import Any

import httpx

from . import config

logger = logging.getLogger("modulo_ia.ollama")

INSTRUCCIONES_BASE = """Eres un asistente especializado en resumir mensajes de correo \
de una plataforma de gestión de tickets.

Reglas:
- Responde siempre en castellano.
- Resume de forma fiel al texto, sin inventar información.
- Usa lenguaje claro y directo, pensado para que un técnico lo lea de un vistazo.
- Si el texto indica una acción pendiente, destácala."""

PLANTILLA_JSON = """Responde EXCLUSIVAMENTE con un objeto JSON válido, sin texto antes ni después \
y sin envolverlo en ```json.

El objeto debe tener exactamente esta forma:
{{"resumen": "el resumen en castellano", "puntos_clave": ["idea 1", "idea 2"]}}

Si no puedes extraer ideas clave, deja el array "puntos_clave" vacío."""


class ErrorModuloIA(Exception):
    """Error funcional del módulo de IA."""


class OllamaClient:
    """Envoltorio sobre la API HTTP de Ollama."""

    def __init__(
        self,
        base_url: str | None = None,
        modelo: str | None = None,
        timeout_s: int | None = None,
    ) -> None:
        self.base_url = (base_url or config.OLLAMA_HOST).rstrip("/")
        self.modelo = modelo or config.MODELO
        self.timeout_s = timeout_s or config.OLLAMA_TIMEOUT_S

    # --- Salud ------------------------------------------------------------
    def version(self) -> str | None:
        try:
            respuesta = httpx.get(f"{self.base_url}/api/version", timeout=5.0)
            respuesta.raise_for_status()
            return str(respuesta.json().get("version", "desconocida"))
        except (httpx.HTTPError, ValueError):
            return None

    def modelos_disponibles(self) -> list[str]:
        try:
            respuesta = httpx.get(f"{self.base_url}/api/tags", timeout=5.0)
            respuesta.raise_for_status()
            datos = respuesta.json()
            return [str(modelo.get("name", "")) for modelo in datos.get("models", [])]
        except (httpx.HTTPError, ValueError):
            return []

    def modelo_disponible(self) -> bool:
        """Comprueba si el modelo configurado está descargado en el servidor."""
        disponibles = self.modelos_disponibles()
        if not disponibles:
            return False
        base = self.modelo.split(":")[0]
        return any(
            nombre == self.modelo or nombre.split(":")[0] == base for nombre in disponibles
        )

    def salud(self) -> dict[str, Any]:
        version = self.version()
        disponible = self.modelo_disponible()
        return {
            "estado": "ok" if disponible else "degradado",
            "modelo": self.modelo,
            "modelo_disponible": disponible,
            "version_ollama": version,
            "detalle": None
            if disponible
            else "El modelo no está descargado en el servidor de Ollama.",
        }

    # --- Resumen ----------------------------------------------------------
    def resumir(self, texto: str, modo: str = "breve") -> dict[str, Any]:
        """Genera un resumen legible del texto mediante el modelo local."""
        inicio = time.monotonic()

        cuerpo = texto.strip()[: config.MAX_CARACTERES]
        if not cuerpo:
            raise ErrorModuloIA("El texto a resumir está vacío.")

        if modo == "detallado":
            instruccion_extra = (
                "Incluye en el resumen el contexto, el estado de la incidencia y "
                "los próximos pasos o acciones pendientes que se mencionen."
            )
        else:
            instruccion_extra = (
                "Resume en dos o tres frases la situación y el estado actual."
            )

        prompt = (
            f"{INSTRUCCIONES_BASE}\n\n"
            f"{instruccion_extra}\n\n"
            f"{PLANTILLA_JSON}\n\n"
            f"TEXTO DEL CORREO:\n\"\"\"\n{cuerpo}\n\"\"\""
        )

        payload = {
            "model": self.modelo,
            "prompt": prompt,
            "stream": False,
            "format": "json",
            "options": {
                "temperature": 0.2,
                "top_p": 0.9,
                "num_ctx": 4096,
            },
        }

        try:
            respuesta = httpx.post(
                f"{self.base_url}/api/generate", json=payload, timeout=self.timeout_s
            )
            respuesta.raise_for_status()
            datos = respuesta.json()
        except httpx.TimeoutException as exc:
            raise ErrorModuloIA("El modelo ha tardado demasiado en responder.") from exc
        except httpx.HTTPError as exc:
            raise ErrorModuloIA(f"El servidor de Ollama no responde: {exc}") from exc

        texto_generado = str(datos.get("response", "")).strip()
        if not texto_generado:
            raise ErrorModuloIA("El modelo ha devuelto una respuesta vacía.")

        resumen, puntos = self._interpretar(texto_generado)

        return {
            "resumen": resumen,
            "puntos_clave": puntos,
            "modelo": self.modelo,
            "latencia_ms": int((time.monotonic() - inicio) * 1000),
        }

    def _interpretar(self, texto: str) -> tuple[str, list[str]]:
        """Interpreta la salida del modelo.

        El modelo se invoca con `format: json`, pero un modelo pequeño puede
        desviarse del formato. En ese caso se degrada de forma controlada:
        se intenta extraer el objeto JSON de la respuesta y, si no es posible,
        se usa el texto generado como resumen.
        """
        candidato = texto.strip()

        # El modelo puede envolver el JSON en un bloque de código markdown.
        if "```" in candidato:
            partes = candidato.split("```")
            for parte in partes:
                limpia = parte.strip()
                if limpia.startswith("json"):
                    limpia = limpia[4:].strip()
                if limpia.startswith("{"):
                    candidato = limpia
                    break

        try:
            datos = json.loads(candidato)
        except json.JSONDecodeError:
            logger.warning("El modelo no ha devuelto JSON válido; se usa el texto plano.")
            return texto.strip(), []

        if not isinstance(datos, dict):
            return texto.strip(), []

        resumen = str(datos.get("resumen", "")).strip() or texto.strip()

        puntos_raw = datos.get("puntos_clave", [])
        if isinstance(puntos_raw, str):
            puntos_raw = [puntos_raw]
        puntos = [
            str(punto).strip()
            for punto in (puntos_raw if isinstance(puntos_raw, list) else [])
            if str(punto).strip()
        ][: config.MAX_PUNTOS_CLAVE]

        return resumen, puntos
