import type { Db } from '../db/connection.js';
import type { CorreoEntrada, EstadoNombre, TipoTicket } from '../domain/types.js';
import { analizarCorreo, nombreRemitente } from '../parsers/correo.analizador.js';
import { logger } from '../utils/logger.js';
import { clienteIA } from './ia.service.js';
import {
  listarNombresProyectos,
  obtenerEstadoPorNombre,
  obtenerUsuarioPorCorreo,
  buscarProyectoPorNombre,
} from './repositorio.referencia.js';
import { numeroDesdeIdentificador } from '../domain/numero-ticket.js';
import {
  insertarMensaje,
  obtenerTicketPorIdentificador,
  obtenerTicketPorNumero,
  actualizarResumenMensaje,
} from './ticket.service.js';

/**
 * Servicio de ingesta de correos (RF1 / H-01 … H-10).
 *
 * Orquesta el ciclo completo de un correo entrante:
 *
 *   analizar  →  ¿extracción correcta?
 *                 ├─ no  → bandeja de mensajes erróneos (H-03, H-09)
 *                 └─ sí  → ¿existe ya el ticket? (H-10)
 *                           ├─ sí  → se añade el mensaje al historial
 *                           └─ no  → se crea el ticket con su primer mensaje
 *                                 → se solicita el resumen al módulo de IA
 */

export type ResultadoIngesta =
  | {
      estado: 'CREADO';
      ticket_id: number;
      identificador_ticket: string;
      proyecto: string;
      mensaje_id: number;
      estado_ticket: EstadoNombre;
      resumen_ia: boolean;
    }
  | {
      estado: 'ACTUALIZADO';
      ticket_id: number;
      identificador_ticket: string;
      proyecto: string;
      mensaje_id: number;
      estado_ticket: EstadoNombre;
      resumen_ia: boolean;
    }
  | {
      estado: 'ERROR';
      mensaje_erroneo_id: number;
      motivo_error: string;
    };

export interface OpcionesIngesta {
  /** Desactiva la llamada al módulo de IA para esta ingesta. */
  sinIA?: boolean;
}

export class ServicioIngesta {
  constructor(
    private readonly db: Db,
    private readonly generarResumen: (
      texto: string,
    ) => Promise<{ resumen: string; puntos_clave: string[] } | null> = async (texto) => {
      const resultado = await clienteIA.resumir(texto);
      return resultado.disponible ? resultado.resumen : null;
    },
  ) {}

  async ingerir(correo: CorreoEntrada, opciones: OpcionesIngesta = {}): Promise<ResultadoIngesta> {
    const proyectos = listarNombresProyectos(this.db);
    const analisis = analizarCorreo(correo, { proyectos });

    if (!analisis.identificador_ticket || !analisis.proyecto) {
      return this.registrarError(correo, analisis.motivo_error ?? 'Correo no procesable');
    }

    const proyecto = buscarProyectoPorNombre(this.db, analisis.proyecto)!;
    const tipo: TipoTicket = analisis.tipo ?? 'INCIDENCIA';

    // La plataforma de ticketing notifica el agente asignado en el propio
    // correo; se resuelve contra los usuarios dados de alta.
    const agente = correo.asignado_email
      ? obtenerUsuarioPorCorreo(this.db, correo.asignado_email)
      : null;

    // El número es la identidad pública del ticket. Si ya existe —aunque el
    // prefijo o el proyecto no coincidan— el correo se añade a ese historial
    // en lugar de abrir otro ticket con la misma URL.
    const numero = numeroDesdeIdentificador(analisis.identificador_ticket);
    const ticketExistente =
      obtenerTicketPorIdentificador(this.db, proyecto.id, analisis.identificador_ticket) ??
      (numero ? obtenerTicketPorNumero(this.db, numero) : null);

    let ticketId: number;
    let estadoNombre: EstadoNombre;
    let resultado: 'CREADO' | 'ACTUALIZADO';

    if (ticketExistente) {
      // H-10: el correo se añade al historial del ticket existente.
      ticketId = ticketExistente.id;
      estadoNombre = analisis.estado ?? 'Abierto';
      const estado = obtenerEstadoPorNombre(this.db, estadoNombre);
      if (estado) {
        // El título del ticket se mantiene estable: no se sobrescribe con
        // el asunto de la respuesta («Re: …»).
        this.db
          .prepare(
            `UPDATE tickets SET estado_id = ?, fecha_actualizacion = ? WHERE id = ?`,
          )
          .run(estado.id, analisis.fecha, ticketId);
      } else {
        this.db
          .prepare('UPDATE tickets SET fecha_actualizacion = ? WHERE id = ?')
          .run(analisis.fecha, ticketId);
      }
      if (agente && ticketExistente.usuario_id !== agente.id) {
        this.db.prepare('UPDATE tickets SET usuario_id = ? WHERE id = ?').run(agente.id, ticketId);
      }
      resultado = 'ACTUALIZADO';
    } else {
      const estado = obtenerEstadoPorNombre(this.db, analisis.estado ?? 'Abierto');
      const info = this.db
        .prepare(
          `INSERT INTO tickets
             (identificador_ticket, proyecto_id, estado_id, usuario_id, tipo, asunto,
              fecha_creacion, fecha_actualizacion)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          analisis.identificador_ticket,
          proyecto.id,
          estado?.id ?? 1,
          agente?.id ?? null,
          tipo,
          analisis.asunto_ticket,
          analisis.fecha,
          analisis.fecha,
        );
      ticketId = Number(info.lastInsertRowid);
      estadoNombre = analisis.estado ?? 'Abierto';
      resultado = 'CREADO';
    }

    const mensaje = insertarMensaje(this.db, {
      ticket_id: ticketId,
      remitente_email: correo.remitente_email,
      remitente_nombre: nombreRemitente(correo),
      asunto: analisis.asunto,
      cuerpo: correo.cuerpo,
      fecha_recepcion: analisis.fecha,
      es_nuevo: 1,
      resumen_ia: null,
      puntos_clave_ia: null,
    });

    // Resumen con IA (persistente y no bloqueante).
    let resumenGenerado = false;
    if (!opciones.sinIA) {
      const resumen = await this.generarResumen(correo.cuerpo);
      if (resumen && resumen.resumen) {
        actualizarResumenMensaje(
          this.db,
          mensaje.id,
          resumen.resumen,
          resumen.puntos_clave ?? [],
        );
        resumenGenerado = true;
      }
    }

    logger.info('Correo procesado', {
      resultado,
      ticket: analisis.identificador_ticket,
      proyecto: analisis.proyecto,
      estado: estadoNombre,
    });

    return {
      estado: resultado,
      ticket_id: ticketId,
      identificador_ticket: analisis.identificador_ticket,
      proyecto: analisis.proyecto,
      mensaje_id: mensaje.id,
      estado_ticket: estadoNombre,
      resumen_ia: resumenGenerado,
    };
  }

  /** Aísla un correo no procesable en la bandeja de mensajes erróneos. */
  private registrarError(correo: CorreoEntrada, motivo: string): ResultadoIngesta {
    const info = this.db
      .prepare(
        `INSERT INTO mensajes_erroneos
           (remitente_email, asunto, cuerpo_crudo, motivo_error, fecha_recepcion, revisado)
         VALUES (?, ?, ?, ?, ?, 0)`,
      )
      .run(
        correo.remitente_email ?? null,
        correo.asunto ?? null,
        correo.cuerpo ?? '',
        motivo,
        new Date().toISOString(),
      );

    logger.warn('Correo aislado en la bandeja de errores', { motivo, id: info.lastInsertRowid });

    return {
      estado: 'ERROR',
      mensaje_erroneo_id: Number(info.lastInsertRowid),
      motivo_error: motivo,
    };
  }
}
