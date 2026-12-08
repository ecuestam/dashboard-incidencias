"""Módulo de inteligencia artificial del cuadro de mando de incidencias.

Expone una fachada HTTP mínima sobre el servidor de Ollama para resumir y
hacer legible el texto de los correos de la plataforma de ticketing.

El módulo es **opcional**: si el modelo no está disponible, el backend
continúa funcionando con normalidad (CA-C4).
"""

__version__ = "1.0.0"
