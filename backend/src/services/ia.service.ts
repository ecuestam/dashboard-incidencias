import { getConfig } from '../config/env.js';
import { logger } from '../utils/logger.js';

/**
 * Cliente del módulo de IA (Ollama + gemma2:2b).
 *
 * El módulo de IA es un servicio **opcional** (CA-C4): si no está
 * disponible, el sistema sigue funcionando con normalidad y simplemente no
 * hay resumen. Ninguna llamada a este cliente puede tumbar la ingesta.
 */

export interface ResumenIA {
  resumen: string;
  puntos_clave: string[];
  modelo: string;
  latencia_ms: number;
}

export interface ResultadoIA {
  disponible: boolean;
  resumen: ResumenIA | null;
  error: string | null;
}

export class ClienteIA {
  constructor(
    private readonly urlBase: string = getConfig().moduloIaUrl,
    private readonly timeoutMs: number = getConfig().moduloIaTimeoutMs,
    private readonly modelo: string = getConfig().moduloIaModelo,
    private readonly habilitado: boolean = getConfig().iaEnabled,
  ) {}

  /** Comprueba que el módulo de IA responde y tiene el modelo cargado. */
  async health(): Promise<{ disponible: boolean; detalle: Record<string, unknown> | null }> {
    if (!this.habilitado) return { disponible: false, detalle: null };
    try {
      const respuesta = await this.conAbort('/health', undefined, 5000);
      if (!respuesta.ok) return { disponible: false, detalle: null };
      return { disponible: true, detalle: (await respuesta.json()) as Record<string, unknown> };
    } catch (error) {
      return { disponible: false, detalle: { error: (error as Error).message } };
    }
  }

  /**
   * Pide al módulo un resumen legible del texto de un correo.
   * Nunca lanza: devuelve `{ disponible: false }` ante cualquier fallo.
   */
  async resumir(texto: string, modo: 'breve' | 'detallado' = 'breve'): Promise<ResultadoIA> {
    if (!this.habilitado) {
      return { disponible: false, resumen: null, error: 'Módulo de IA deshabilitado' };
    }
    if (!texto.trim()) {
      return { disponible: false, resumen: null, error: 'Texto vacío' };
    }

    const inicio = Date.now();
    try {
      const respuesta = await this.conAbort(
        '/resumir',
        {
          texto: texto.slice(0, getConfig().iaMaxCaracteres),
          modo,
          modelo: this.modelo,
        },
        this.timeoutMs,
      );

      if (!respuesta.ok) {
        const detalle = await respuesta.text();
        logger.warn('El módulo de IA respondió con error', {
          status: respuesta.status,
          detalle: detalle.slice(0, 300),
        });
        return {
          disponible: false,
          resumen: null,
          error: `El módulo de IA respondió ${respuesta.status}`,
        };
      }

      const datos = (await respuesta.json()) as {
        resumen?: string;
        puntos_clave?: string[];
        modelo?: string;
      };

      return {
        disponible: true,
        resumen: {
          resumen: (datos.resumen ?? '').trim(),
          puntos_clave: Array.isArray(datos.puntos_clave) ? datos.puntos_clave : [],
          modelo: datos.modelo ?? this.modelo,
          latencia_ms: Date.now() - inicio,
        },
        error: null,
      };
    } catch (error) {
      logger.warn('No se pudo contactar con el módulo de IA', (error as Error).message);
      return {
        disponible: false,
        resumen: null,
        error: (error as Error).message,
      };
    }
  }

  private async conAbort(
    ruta: string,
    cuerpo: unknown,
    timeoutMs: number,
  ): Promise<Response> {
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), timeoutMs);
    try {
      return await fetch(`${this.urlBase}${ruta}`, {
        method: cuerpo === undefined ? 'GET' : 'POST',
        headers: cuerpo === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        signal: controlador.signal,
      });
    } finally {
      clearTimeout(temporizador);
    }
  }
}

export const clienteIA = new ClienteIA();
