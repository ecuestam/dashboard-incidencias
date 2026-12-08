"""Pruebas del módulo de IA.

Se comprueba la lógica de la fachada sin necesidad de un modelo real: el
cliente de Ollama se sustituye por un doble de prueba.

    ../.venv/bin/pytest tests -q
"""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import main  # noqa: E402
from app.ollama_client import ErrorModuloIA, OllamaClient  # noqa: E402


class ClienteFalso:
    """Doble de prueba del cliente de Ollama."""

    def __init__(self, respuesta: dict | None = None, error: Exception | None = None) -> None:
        self.respuesta = respuesta
        self.error = error

    def salud(self) -> dict:
        return {
            "estado": "ok",
            "modelo": "gemma2:2b",
            "modelo_disponible": True,
            "version_ollama": "0.0.0-test",
            "detalle": None,
        }

    def resumir(self, texto: str, modo: str = "breve") -> dict:
        if self.error:
            raise self.error
        return {
            "resumen": f"Resumen de prueba ({modo}): {texto[:30]}",
            "puntos_clave": ["idea 1", "idea 2"],
            "modelo": "gemma2:2b",
            "latencia_ms": 12,
        }


@pytest.fixture
def cliente(monkeypatch):
    falso = ClienteFalso()
    monkeypatch.setattr(main, "cliente", falso)
    return falso


def test_health_devuelve_el_estado_del_modulo(cliente):
    with TestClient(main.app) as test:
        respuesta = test.get("/health")
    assert respuesta.status_code == 200
    assert respuesta.json()["modelo_disponible"] is True


def test_resumir_devuelve_resumen_y_puntos_clave(cliente):
    with TestClient(main.app) as test:
        respuesta = test.post(
            "/resumir",
            json={"texto": "El checkout falla con tarjetas VISA.", "modo": "breve"},
        )
    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert "Resumen de prueba" in cuerpo["resumen"]
    assert cuerpo["puntos_clave"] == ["idea 1", "idea 2"]
    assert cuerpo["modelo"] == "gemma2:2b"


def test_resumir_rechaza_texto_vacio():
    with TestClient(main.app) as test:
        respuesta = test.post("/resumir", json={"texto": ""})
    assert respuesta.status_code == 422


def test_resumir_devuelve_503_si_el_modelo_no_responde(monkeypatch):
    monkeypatch.setattr(main, "cliente", ClienteFalso(error=ErrorModuloIA("sin modelo")))
    with TestClient(main.app) as test:
        respuesta = test.post("/resumir", json={"texto": "texto"})
    assert respuesta.status_code == 503
    assert "sin modelo" in respuesta.json()["detail"]


def test_resumir_lote_no_se_interrumpe_por_un_fallo(monkeypatch):
    class ClienteMixto(ClienteFalso):
        def resumir(self, texto: str, modo: str = "breve") -> dict:
            if texto == "malo":
                raise ErrorModuloIA("fallo parcial")
            return super().resumir(texto, modo)

    monkeypatch.setattr(main, "cliente", ClienteMixto())
    with TestClient(main.app) as test:
        respuesta = test.post("/resumir-lote", json={"textos": ["bueno", "malo", "bueno"]})

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert cuerpo["total"] == 3
    assert cuerpo["correctos"] == 2


class TestInterpretacion:
    """Prueba la interpretación de la salida del modelo."""

    def test_interpreta_json_valido(self):
        cliente = OllamaClient()
        resumen, puntos = cliente._interpretar(
            '{"resumen": "Texto resumido", "puntos_clave": ["a", "b"]}'
        )
        assert resumen == "Texto resumido"
        assert puntos == ["a", "b"]

    def test_interpreta_json_envuelto_en_bloque_markdown(self):
        cliente = OllamaClient()
        resumen, puntos = cliente._interpretar(
            '```json\n{"resumen": "Texto resumido", "puntos_clave": ["a"]}\n```'
        )
        assert resumen == "Texto resumido"
        assert puntos == ["a"]

    def test_degrada_a_texto_plano_si_el_json_no_es_valido(self):
        cliente = OllamaClient()
        resumen, puntos = cliente._interpretar("El modelo se ha salido del formato.")
        assert resumen == "El modelo se ha salido del formato."
        assert puntos == []

    def test_tolera_puntos_clave_como_texto(self):
        cliente = OllamaClient()
        resumen, puntos = cliente._interpretar(
            '{"resumen": "R", "puntos_clave": "un único punto"}'
        )
        assert resumen == "R"
        assert puntos == ["un único punto"]
