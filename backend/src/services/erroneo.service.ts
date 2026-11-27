import type { Db } from '../db/connection.js';
import type { CorreoEntrada, MensajeErroneo } from '../domain/types.js';
import { logger } from '../utils/logger.js';
import { normalizarFecha } from '../utils/fecha.js';
import type { ResultadoIngesta } from './ingesta.service.js';

/**
 * Bandeja de mensajes erróneos (H-03, H-09).
 *
 * Aísla los correos que el sistema no puede clasificar para que un
 * administrador los revise manualmente y, opcionalmente, reintente su
 * procesado una vez corregido el origen del problema.
 */
export class ServicioErroneos {
  constructor(private readonly db: Db) {}

  listar(soloSinRevisar = false): MensajeErroneo[] {
    const where = soloSinRevisar ? 'WHERE revisado = 0' : '';
    return this.db
      .prepare(`SELECT * FROM mensajes_erroneos ${where} ORDER BY fecha_recepcion DESC, id DESC`)
      .all() as MensajeErroneo[];
  }

  obtener(id: number): MensajeErroneo | null {
    return (
      (this.db.prepare('SELECT * FROM mensajes_erroneos WHERE id = ?').get(id) as MensajeErroneo) ??
      null
    );
  }

  marcarRevisado(id: number, revisado = true): MensajeErroneo | null {
    this.db.prepare('UPDATE mensajes_erroneos SET revisado = ? WHERE id = ?').run(
      revisado ? 1 : 0,
      id,
    );
    return this.obtener(id);
  }

  eliminar(id: number): boolean {
    const info = this.db.prepare('DELETE FROM mensajes_erroneos WHERE id = ?').run(id);
    return info.changes > 0;
  }

  /**
   * Reintenta el procesado de un mensaje erróneo: reconstruye el correo
   * desde la fila almacenada y vuelve a pasarlo por la ingesta.
   */
  reintentar(id: number, ingerir: (correo: CorreoEntrada) => Promise<ResultadoIngesta>) {
    const erroneo = this.obtener(id);
    if (!erroneo) return null;

    const correo: CorreoEntrada = {
      remitente_email: erroneo.remitente_email ?? 'desconocido@localhost',
      asunto: erroneo.asunto ?? '',
      cuerpo: erroneo.cuerpo_crudo,
      fecha: normalizarFecha(erroneo.fecha_recepcion),
    };

    return ingerir(correo);
  }

  /** Registra el resultado de un reintento: si funciona, la fila se elimina. */
  cerrarSiResuelto(id: number, resultado: ResultadoIngesta): void {
    if (resultado.estado !== 'ERROR') {
      this.eliminar(id);
      logger.info('Mensaje erróneo resuelto tras el reintento', { id });
    } else {
      this.marcarRevisado(id, true);
    }
  }
}
