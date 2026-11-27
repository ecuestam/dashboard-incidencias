import { readFile } from 'node:fs/promises';
import { getConfig } from '../config/env.js';
import type { CorreoEntrada } from '../domain/types.js';
import { normalizarFecha } from '../utils/fecha.js';
import { logger } from '../utils/logger.js';
import type {
  ListarCorreosOptions,
  ProveedorCorreo,
} from './proveedor.correo.js';

/**
 * Proveedor de correo simulado (mock).
 *
 * Es el proveedor por defecto del proyecto: el plan de trabajo (§1.4) opta
 * expresamente por el «mockeo de los datos de entrada para la ingesta de
 * correos» para garantizar un entorno de pruebas estable y controlado.
 *
 * Los correos de prueba se leen de un fichero JSON con la misma forma que
 * emite una plataforma de ticketing, de modo que el resto del sistema
 * (parser, clasificador, persistencia) funciona con datos realistas.
 */
export class ProveedorMock implements ProveedorCorreo {
  readonly nombre = 'mock';

  constructor(private readonly rutaFichero?: string) {}

  private get ruta(): string {
    return this.rutaFichero ?? getConfig().mailMockFixtures;
  }

  async listar(opciones: ListarCorreosOptions = {}): Promise<CorreoEntrada[]> {
    const contenido = await readFile(this.ruta, 'utf8');
    const datos = JSON.parse(contenido) as unknown;

    const credenciales = Array.isArray(datos)
      ? datos
      : ((datos as { credenciales?: unknown }).credenciales ?? []);

    if (!Array.isArray(credenciales)) {
      logger.warn('El fichero de credenciales mock no contiene un array de correos', {
        ruta: this.ruta,
      });
      return [];
    }

    const correos = credenciales as CorreoEntrada[];

    let resultado = correos;
    if (opciones.desde) {
      const limite = normalizarFecha(opciones.desde);
      resultado = resultado.filter((correo) => {
        const fecha = normalizarFecha(correo.fecha ?? null);
        return fecha !== null && limite !== null && fecha >= limite;
      });
    }
    if (opciones.limite !== undefined && opciones.limite >= 0) {
      resultado = resultado.slice(0, opciones.limite);
    }

    return resultado;
  }
}
