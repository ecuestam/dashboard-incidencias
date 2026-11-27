import type { Db } from '../db/connection.js';
import {
  formatearIdentificador,
  numeroDesdeIdentificador,
  siguienteNumeroGlobal,
} from '../domain/numero-ticket.js';
import type {
  Estadisticas,
  GrupoEstado,
  Mensaje,
  MensajeDetallado,
  Rol,
  Ticket,
  TicketDetallado,
  TipoTicket,
} from '../domain/types.js';
import { instanteDesdeTexto } from '../utils/fecha.js';

/**
 * Servicio de tickets: consulta con filtros multicriterio, detalle e historial.
 *
 * La intersección de criterios (H-23) se resuelve en SQL mediante una
 * construcción dinâmica de la cláusula WHERE con parámetros vinculados, de
 * modo que no existe concatenación de valores del usuario en la consulta.
 */

/** Criterios de filtrado del cuadro de mando (H-19 … H-23). */
export interface FiltrosTicket {
  proyectoId?: number | null;
  estadoId?: number | null;
  /** Filtra por un grupo de estados: ABIERTO | EN_PROCESO | CERRADO. */
  grupo?: GrupoEstado | null;
  /** Id del usuario asignado; `null` significa "sin asignar". */
  asignadoId?: number | null;
  sinAsignar?: boolean;
  desde?: string | null;
  hasta?: string | null;
  /** Búsqueda libre por asunto o identificador de ticket (H-22). */
  q?: string | null;
  /** Orden por fecha de actualización (H-14). */
  orden?: 'fecha_actualizacion' | 'fecha_creacion' | 'identificador_ticket';
  direccion?: 'asc' | 'desc';
  pagina?: number;
  tamano?: number;
}

export interface ResultadoListado {
  tickets: TicketDetallado[];
  total: number;
  pagina: number;
  tamano: number;
  totalPaginas: number;
}

const SELECT_TICKET = `
  SELECT
    t.*,
    p.nombre        AS proyecto_nombre,
    e.nombre        AS estado_nombre,
    e.codigo_color  AS estado_color,
    e.grupo         AS estado_grupo,
    u.nombre        AS usuario_nombre,
    u.correo        AS usuario_correo,
    (SELECT m.remitente_email FROM mensajes m
      WHERE m.ticket_id = t.id
      ORDER BY m.fecha_recepcion ASC, m.id ASC LIMIT 1)                             AS remitente_email,
    (SELECT COUNT(*) FROM mensajes m WHERE m.ticket_id = t.id)                       AS total_mensajes,
    (SELECT COUNT(*) FROM mensajes m WHERE m.ticket_id = t.id AND m.es_nuevo = 1)     AS mensajes_nuevos,
    (SELECT COUNT(*) FROM mensajes m WHERE m.ticket_id = t.id AND m.resumen_ia IS NOT NULL) AS tiene_ia
  FROM tickets t
  JOIN proyectos p ON p.id = t.proyecto_id
  JOIN estados   e ON e.id = t.estado_id
  LEFT JOIN usuarios u ON u.id = t.usuario_id
`;

function construirWhere(filtros: FiltrosTicket): {
  sql: string;
  params: unknown[];
} {
  const condiciones: string[] = [];
  const params: unknown[] = [];

  if (filtros.proyectoId !== undefined && filtros.proyectoId !== null) {
    condiciones.push('t.proyecto_id = ?');
    params.push(filtros.proyectoId);
  }

  if (filtros.estadoId !== undefined && filtros.estadoId !== null) {
    condiciones.push('t.estado_id = ?');
    params.push(filtros.estadoId);
  }

  if (filtros.grupo) {
    condiciones.push('e.grupo = ?');
    params.push(filtros.grupo);
  }

  if (filtros.asignadoId !== undefined && filtros.asignadoId !== null) {
    condiciones.push('t.usuario_id = ?');
    params.push(filtros.asignadoId);
  }

  if (filtros.sinAsignar) {
    condiciones.push('t.usuario_id IS NULL');
  }

  if (filtros.desde) {
    condiciones.push('t.fecha_actualizacion >= ?');
    params.push(`${filtros.desde.slice(0, 10)} 00:00`);
  }

  if (filtros.hasta) {
    condiciones.push('t.fecha_actualizacion <= ?');
    params.push(`${filtros.hasta.slice(0, 10)} 23:59`);
  }

  if (filtros.q?.trim()) {
    const termino = `%${filtros.q.trim().toLowerCase()}%`;
    condiciones.push(
      '(lower(t.identificador_ticket) LIKE ? OR lower(t.asunto) LIKE ? OR lower(p.nombre) LIKE ?)',
    );
    params.push(termino, termino, termino);
  }

  return {
    sql: condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '',
    params,
  };
}

const COLUMNAS_ORDEN: Record<string, string> = {
  fecha_actualizacion: 't.fecha_actualizacion',
  fecha_creacion: 't.fecha_creacion',
  identificador_ticket: 't.identificador_ticket',
};

export function listarTickets(db: Db, filtros: FiltrosTicket = {}): ResultadoListado {
  const { sql, params } = construirWhere(filtros);
  const total = (
    db
      .prepare(
        `SELECT COUNT(*) AS total FROM tickets t
         JOIN proyectos p ON p.id = t.proyecto_id
         JOIN estados e ON e.id = t.estado_id ${sql}`,
      )
      .get(...params) as { total: number }
  ).total;

  const pagina = Math.max(1, filtros.pagina ?? 1);
  const tamano = Math.min(200, Math.max(1, filtros.tamano ?? 50));
  const columna = COLUMNAS_ORDEN[filtros.orden ?? 'fecha_actualizacion'] ?? 't.fecha_actualizacion';
  const direccion = (filtros.direccion ?? 'desc') === 'asc' ? 'ASC' : 'DESC';

  const tickets = db
    .prepare(
      `${SELECT_TICKET} ${sql} ORDER BY ${columna} ${direccion}, t.id DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, tamano, (pagina - 1) * tamano) as TicketDetallado[];

  return {
    tickets,
    total,
    pagina,
    tamano,
    totalPaginas: Math.max(1, Math.ceil(total / tamano)),
  };
}

export function obtenerTicket(db: Db, id: number): TicketDetallado | null {
  return (db.prepare(`${SELECT_TICKET} WHERE t.id = ?`).get(id) as TicketDetallado) ?? null;
}

/**
 * Localiza un ticket por el número público (`1047` en `INC-1047`).
 * No filtra por prefijo ni por proyecto: ese número identifica un solo ticket.
 */
export function obtenerTicketPorNumero(db: Db, numero: number): TicketDetallado | null {
  if (!Number.isInteger(numero) || numero <= 0) return null;

  return (
    (db
      .prepare(
        `${SELECT_TICKET}
         WHERE CAST(substr(t.identificador_ticket, instr(t.identificador_ticket, '-') + 1) AS INTEGER) = ?`,
      )
      .get(numero) as TicketDetallado) ?? null
  );
}

/** Números ya ocupados, vengan de una solicitud o de una incidencia. */
export function listarNumerosTicket(db: Db): number[] {
  const filas = db.prepare('SELECT identificador_ticket FROM tickets').all() as Array<{
    identificador_ticket: string;
  }>;

  return filas.flatMap((fila) => {
    const numero = numeroDesdeIdentificador(fila.identificador_ticket);
    return numero === null ? [] : [numero];
  });
}

/**
 * Reserva el siguiente identificador de la serie única.
 * El tipo solo elige el prefijo; el número es el máximo global + 1.
 */
export function reservarSiguienteIdentificador(db: Db, tipo: TipoTicket): string {
  return formatearIdentificador(tipo, siguienteNumeroGlobal(listarNumerosTicket(db)));
}

export function obtenerTicketPorIdentificador(
  db: Db,
  proyectoId: number,
  identificador: string,
): Ticket | null {
  return (
    (db
      .prepare(
        'SELECT * FROM tickets WHERE proyecto_id = ? AND upper(identificador_ticket) = upper(?)',
      )
      .get(proyectoId, identificador) as Ticket) ?? null
  );
}

export function listarMensajes(db: Db, ticketId: number): MensajeDetallado[] {
  const filas = db
    .prepare(
      `SELECT * FROM mensajes WHERE ticket_id = ?
       ORDER BY fecha_recepcion ASC, id ASC`,
    )
    .all(ticketId) as Mensaje[];

  return filas.map((mensaje) => ({
    ...mensaje,
    puntos_clave_ia: mensaje.puntos_clave_ia
      ? (JSON.parse(mensaje.puntos_clave_ia) as string[])
      : null,
  }));
}

export function obtenerMensaje(db: Db, id: number): Mensaje | null {
  return (db.prepare('SELECT * FROM mensajes WHERE id = ?').get(id) as Mensaje) ?? null;
}

export function insertarMensaje(db: Db, mensaje: Omit<Mensaje, 'id'>): Mensaje {
  const info = db
    .prepare(
      `INSERT INTO mensajes
         (ticket_id, remitente_email, remitente_nombre, asunto, cuerpo,
          fecha_recepcion, es_nuevo, resumen_ia, puntos_clave_ia)
       VALUES (@ticket_id, @remitente_email, @remitente_nombre, @asunto, @cuerpo,
               @fecha_recepcion, @es_nuevo, @resumen_ia, @puntos_clave_ia)`,
    )
    .run({ ...mensaje, es_nuevo: mensaje.es_nuevo ?? 1 });

  return obtenerMensaje(db, Number(info.lastInsertRowid))!;
}

export function actualizarResumenMensaje(
  db: Db,
  mensajeId: number,
  resumen: string,
  puntosClave: string[],
): void {
  db.prepare(
    'UPDATE mensajes SET resumen_ia = ?, puntos_clave_ia = ? WHERE id = ?',
  ).run(resumen, JSON.stringify(puntosClave), mensajeId);
}

/**
 * Marca como vistos los mensajes nuevos de un ticket (H-16).
 * Se ejecuta cuando el usuario abre el detalle de la incidencia.
 */
export function marcarMensajesVistos(db: Db, ticketId: number): number {
  const info = db
    .prepare('UPDATE mensajes SET es_nuevo = 0 WHERE ticket_id = ? AND es_nuevo = 1')
    .run(ticketId);
  return info.changes;
}

/**
 * Quién puede cambiar el responsable de un ticket.
 *
 * El administrador asigna, reasigna o deja el ticket sin responsable.
 * Cualquier otro rol sólo puede asignarse un ticket que aún no tiene
 * responsable: así sale de «Sin asignar» sin poder reasignar el trabajo
 * de otra persona.
 */
export function puedeAsignarTicket(opciones: {
  rol: Rol;
  actorId: number;
  usuarioDestinoId: number | null;
  responsableActualId: number | null;
}): boolean {
  if (opciones.rol === 'ADMINISTRADOR') return true;
  return opciones.usuarioDestinoId === opciones.actorId && opciones.responsableActualId === null;
}

export function asignarTicket(db: Db, ticketId: number, usuarioId: number | null): void {
  db.prepare(
    `UPDATE tickets SET usuario_id = ?, fecha_actualizacion = datetime('now') WHERE id = ?`,
  ).run(usuarioId, ticketId);
}

export function cambiarEstadoTicket(db: Db, ticketId: number, estadoId: number): void {
  db.prepare(
    `UPDATE tickets SET estado_id = ?, fecha_actualizacion = datetime('now') WHERE id = ?`,
  ).run(estadoId, ticketId);
}

/** Métricas globales para los contadores de la cabecera (H-13). */
export function calcularEstadisticas(db: Db): Estadisticas {
  const porEstado = db
    .prepare(
      `SELECT e.nombre, e.codigo_color AS color, COUNT(t.id) AS total
       FROM estados e
       LEFT JOIN tickets t ON t.estado_id = e.id
       GROUP BY e.id
       ORDER BY e.id ASC`,
    )
    .all() as Array<{ nombre: string; color: string; total: number }>;

  const porGrupo: Record<GrupoEstado, number> = {
    ABIERTO: 0,
    EN_PROCESO: 0,
    CERRADO: 0,
  };
  for (const fila of porEstado) {
    const estado = db
      .prepare('SELECT grupo FROM estados WHERE nombre = ?')
      .get(fila.nombre) as { grupo: GrupoEstado } | undefined;
    if (estado) porGrupo[estado.grupo] += fila.total;
  }

  const total = (
    db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as { total: number }
  ).total;

  const errores = (
    db.prepare('SELECT COUNT(*) AS total FROM mensajes_erroneos').get() as {
      total: number;
    }
  ).total;

  const erroresSinRevisar = (
    db
      .prepare('SELECT COUNT(*) AS total FROM mensajes_erroneos WHERE revisado = 0')
      .get() as { total: number }
  ).total;

  const sinAsignar = (
    db.prepare('SELECT COUNT(*) AS total FROM tickets WHERE usuario_id IS NULL').get() as {
      total: number;
    }
  ).total;

  const conIa = (
    db
      .prepare('SELECT COUNT(DISTINCT ticket_id) AS total FROM mensajes WHERE resumen_ia IS NOT NULL')
      .get() as { total: number }
  ).total;

  return {
    total,
    por_grupo: porGrupo,
    por_estado: porEstado.map((fila) => ({
      nombre: fila.nombre,
      color: fila.color,
      total: fila.total,
    })),
    mensajes_erroneos: errores,
    mensajes_erroneos_sin_revisar: erroresSinRevisar,
    tickets_sin_asignar: sinAsignar,
    tickets_con_ia: conIa,
  };
}

/** Ordena mensajes por instante real (no lexicográfico) — usado en el CSV. */
export function ordenarPorInstante(mensajes: Mensaje[]): Mensaje[] {
  return [...mensajes].sort(
    (a, b) => instanteDesdeTexto(a.fecha_recepcion) - instanteDesdeTexto(b.fecha_recepcion),
  );
}
