import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/connection.js';
import type { TicketDetallado } from '../domain/types.js';
import { autenticado, requiereRol } from '../middleware/auth.middleware.js';
import { asyncHandler, datosValidados, ErrorHttp, validar } from '../middleware/error.middleware.js';
import { clienteIA } from '../services/ia.service.js';
import {
  listarEstados,
  listarNombresProyectos,
  listarProyectos,
  listarUsuarios,
  obtenerEstadoPorNombre,
  obtenerUsuario,
} from '../services/repositorio.referencia.js';
import {
  actualizarResumenMensaje,
  asignarTicket,
  calcularEstadisticas,
  cambiarEstadoTicket,
  insertarMensaje,
  listarMensajes,
  listarTickets,
  marcarMensajesVistos,
  obtenerTicket,
  obtenerTicketPorNumero,
  puedeAsignarTicket,
  type FiltrosTicket,
} from '../services/ticket.service.js';
import { aCSV } from '../utils/csv.js';
import { ahora } from '../utils/fecha.js';

/**
 * El segmento de la URL es el número del ticket (`1047`), no la clave
 * subrogada. Así `/api/tickets/1047` abre INC-1047 o REQ-1047, el que exista.
 */
function ticketPorNumero(db: Db, parametro: unknown): TicketDetallado {
  const texto: unknown = Array.isArray(parametro) ? parametro[0] : parametro;
  if (typeof texto !== 'string' || !/^\d+$/.test(texto)) {
    throw new ErrorHttp('NO_ENCONTRADO', 'El ticket solicitado no existe.', 404);
  }

  const numero = Number(texto);
  if (!Number.isSafeInteger(numero) || numero <= 0) {
    throw new ErrorHttp('NO_ENCONTRADO', 'El ticket solicitado no existe.', 404);
  }

  const ticket = obtenerTicketPorNumero(db, numero);
  if (!ticket) {
    throw new ErrorHttp('NO_ENCONTRADO', 'El ticket solicitado no existe.', 404);
  }
  return ticket;
}

/** Rutas de tickets (RF3, RF5, RF6 · H-11 … H-18, H-19 … H-30, H-35). */
export function crearRutasTickets(db: Db): Router {
  const router = Router();
  router.use(autenticado(db));

  // --- Listado con filtros multicriterio --------------------------------
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const q = req.query;
      const filtros: FiltrosTicket = {
        proyectoId: q['proyectoId'] ? Number(q['proyectoId']) : null,
        estadoId: q['estadoId'] ? Number(q['estadoId']) : null,
        grupo: (q['grupo'] as FiltrosTicket['grupo']) ?? null,
        asignadoId:
          q['asignadoId'] === 'sin_asignar'
            ? null
            : q['asignadoId']
              ? Number(q['asignadoId'])
              : null,
        sinAsignar: q['asignadoId'] === 'sin_asignar',
        desde: (q['desde'] as string) ?? null,
        hasta: (q['hasta'] as string) ?? null,
        q: (q['q'] as string) ?? null,
        orden: (q['orden'] as FiltrosTicket['orden']) ?? 'fecha_actualizacion',
        direccion: q['dir'] === 'asc' ? 'asc' : 'desc',
        pagina: q['pagina'] ? Number(q['pagina']) : 1,
        tamano: q['tamano'] ? Number(q['tamano']) : 50,
      };

      res.status(200).json(listarTickets(db, filtros));
    }),
  );

  // --- Exportación CSV del listado filtrado (H-35) ----------------------
  router.get(
    '/export.csv',
    asyncHandler(async (req, res) => {
      const q = req.query;
      const resultado = listarTickets(db, {
        proyectoId: q['proyectoId'] ? Number(q['proyectoId']) : null,
        estadoId: q['estadoId'] ? Number(q['estadoId']) : null,
        grupo: (q['grupo'] as FiltrosTicket['grupo']) ?? null,
        asignadoId:
          q['asignadoId'] === 'sin_asignar'
            ? null
            : q['asignadoId']
              ? Number(q['asignadoId'])
              : null,
        sinAsignar: q['asignadoId'] === 'sin_asignar',
        desde: (q['desde'] as string) ?? null,
        hasta: (q['hasta'] as string) ?? null,
        q: (q['q'] as string) ?? null,
        pagina: 1,
        tamano: 200,
      });

      const csv = aCSV(
        [
          'Identificador',
          'Tipo',
          'Proyecto',
          'Estado',
          'Asignado a',
          'Asunto',
          'Fecha creación',
          'Última actualización',
          'Mensajes',
          'Mensajes nuevos',
        ],
        resultado.tickets.map((t) => [
          t.identificador_ticket,
          t.tipo,
          t.proyecto_nombre,
          t.estado_nombre,
          t.usuario_nombre ?? 'Sin asignar',
          t.asunto,
          t.fecha_creacion,
          t.fecha_actualizacion,
          t.total_mensajes,
          t.mensajes_nuevos,
        ]),
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="tickets-${new Date().toISOString().slice(0, 10)}.csv"`,
      );
      res.status(200).send(csv);
    }),
  );

  // --- Detalle de un ticket (H-26, H-27, H-28) --------------------------
  router.get(
    '/:numero',
    asyncHandler(async (req, res) => {
      const ticket = ticketPorNumero(db, req.params['numero']);
      const id = ticket.id;

      const mensajes = listarMensajes(db, id);
      // Al abrir el detalle, los mensajes nuevos dejan de marcarse como nuevos.
      const marcados = marcarMensajesVistos(db, id);

      res.status(200).json({
        ticket: { ...ticket, mensajes_nuevos: 0 },
        mensajes,
        mensajes_marcados_como_vistos: marcados,
      });
    }),
  );

  // --- Asignación / reasignación -----------------------------------------
  // El administrador asigna a cualquiera. El resto de roles sólo puede
  // asignarse a sí mismo un ticket que todavía figura como «Sin asignar».
  router.post(
    '/:id/asignar',
    requiereRol('ADMINISTRADOR', 'GESTOR'),
    validar(
      z.object({
        body: z.object({
          usuarioId: z.number().int().positive().nullable(),
        }),
      }),
    ),
    asyncHandler(async (req, res) => {
      const ticket = ticketPorNumero(db, req.params['id']);
      const id = ticket.id;
      const { usuarioId } = datosValidados<{ body: { usuarioId: number | null } }>(res).body;
      const actor = req.usuario;
      if (!actor) {
        throw new ErrorHttp('NO_AUTENTICADO', 'Se requiere un token de sesión válido.', 401);
      }

      if (
        !puedeAsignarTicket({
          rol: actor.rol,
          actorId: actor.id,
          usuarioDestinoId: usuarioId,
          responsableActualId: ticket.usuario_id,
        })
      ) {
        throw new ErrorHttp(
          'SIN_PERMISOS',
          'Sólo puedes asignarte un ticket que esté sin asignar.',
          403,
        );
      }

      if (usuarioId !== null && !obtenerUsuario(db, usuarioId)) {
        throw new ErrorHttp('USUARIO_INVALIDO', 'El usuario indicado no existe.', 400);
      }

      asignarTicket(db, id, usuarioId);
      res.status(200).json({ ticket: obtenerTicket(db, id) });
    }),
  );

  // --- Cambio de estado --------------------------------------------------
  router.post(
    '/:id/estado',
    requiereRol('ADMINISTRADOR', 'GESTOR'),
    validar(
      z.object({
        body: z.object({
          estado: z.string().min(2),
        }),
      }),
    ),
    asyncHandler(async (req, res) => {
      const ticket = ticketPorNumero(db, req.params['id']);
      const id = ticket.id;
      const { estado } = datosValidados<{ body: { estado: string } }>(res).body;

      const fila = obtenerEstadoPorNombre(db, estado);
      if (!fila) {
        throw new ErrorHttp('ESTADO_INVALIDO', `El estado «${estado}» no existe.`, 400);
      }

      cambiarEstadoTicket(db, id, fila.id);
      res.status(200).json({ ticket: obtenerTicket(db, id) });
    }),
  );

  // --- Añadir un mensaje al historial ------------------------------------
  router.post(
    '/:id/mensajes',
    validar(
      z.object({
        body: z.object({
          cuerpo: z.string().min(1, 'El mensaje no puede estar vacío.'),
          asunto: z.string().optional(),
        }),
      }),
    ),
    asyncHandler(async (req, res) => {
      const ticket = ticketPorNumero(db, req.params['id']);
      const id = ticket.id;
      const { cuerpo, asunto } = datosValidados<{
        body: { cuerpo: string; asunto?: string };
      }>(res).body;

      const usuario = req.usuario!;
      const mensaje = insertarMensaje(db, {
        ticket_id: id,
        remitente_email: usuario.correo,
        remitente_nombre: usuario.nombre,
        asunto: asunto ?? `Respuesta a ${ticket.identificador_ticket}`,
        cuerpo,
        fecha_recepcion: ahora(),
        es_nuevo: 0,
        resumen_ia: null,
        puntos_clave_ia: null,
      });

      db.prepare(
        `UPDATE tickets SET fecha_actualizacion = ?, asunto = ? WHERE id = ?`,
      ).run(mensaje.fecha_recepcion, asunto ?? ticket.asunto, id);

      res.status(201).json({ mensaje });
    }),
  );

  // --- Regenerar el resumen de IA de un ticket ---------------------------
  router.post(
    '/:id/resumir',
    asyncHandler(async (req, res) => {
      const ticket = ticketPorNumero(db, req.params['id']);
      const id = ticket.id;

      const mensajes = listarMensajes(db, id);
      let actualizados = 0;

      for (const mensaje of mensajes) {
        const resultado = await clienteIA.resumir(mensaje.cuerpo);
        if (resultado.disponible && resultado.resumen) {
          actualizarResumenMensaje(
            db,
            mensaje.id,
            resultado.resumen.resumen,
            resultado.resumen.puntos_clave,
          );
          actualizados += 1;
        }
      }

      res.status(200).json({
        ticket_id: id,
        mensajes_resumidos: actualizados,
        mensajes: listarMensajes(db, id),
      });
    }),
  );

  return router;
}

/** Rutas de catálogos: proyectos, estados, usuarios y estadísticas. */
export function crearRutasCatalogos(db: Db): Router {
  const router = Router();
  router.use(autenticado(db));

  router.get(
    '/proyectos',
    asyncHandler(async (_req, res) => {
      const proyectos = listarProyectos(db).map((proyecto) => ({
        ...proyecto,
        total_tickets: (
          db
            .prepare('SELECT COUNT(*) AS total FROM tickets WHERE proyecto_id = ?')
            .get(proyecto.id) as { total: number }
        ).total,
      }));
      res.status(200).json({ proyectos });
    }),
  );

  router.get(
    '/proyectos/nombres',
    asyncHandler(async (_req, res) => {
      res.status(200).json({ proyectos: listarNombresProyectos(db) });
    }),
  );

  router.get(
    '/estados',
    asyncHandler(async (_req, res) => {
      res.status(200).json({ estados: listarEstados(db) });
    }),
  );

  router.get(
    '/estadisticas',
    asyncHandler(async (_req, res) => {
      res.status(200).json(calcularEstadisticas(db));
    }),
  );

  router.get(
    '/usuarios',
    asyncHandler(async (_req, res) => {
      res.status(200).json({ usuarios: listarUsuarios(db) });
    }),
  );

  return router;
}
