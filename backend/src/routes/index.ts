import { Router } from 'express';
import type { Db } from '../db/connection.js';
import { autenticado, requiereRol } from '../middleware/auth.middleware.js';
import { asyncHandler, datosValidados, ErrorHttp, validar } from '../middleware/error.middleware.js';
import { z } from 'zod';
import type { ProveedorCorreo } from '../mail/proveedor.correo.js';
import { ServicioAuth } from '../services/auth.service.js';
import { clienteIA } from '../services/ia.service.js';
import { crearRutasAuth } from './auth.routes.js';
import { crearRutasErroneos, crearRutasIngesta } from './ingesta.routes.js';
import { crearRutasCatalogos, crearRutasTickets } from './tickets.routes.js';

/**
 * Ensamblado de la API REST.
 *
 * Estructura de rutas:
 *
 *   /api/salud              → comprobación de estado (público)
 *   /api/auth/*             → autenticación
 *   /api/ingesta/*          → ingesta de correo (webhook, mock, Gmail)
 *   /api/tickets/*          → tickets, filtros, detalle, exportación
 *   /api/catalogos/*        → proyectos, estados, estadísticas, usuarios
 *   /api/mensajes-erroneos/*→ bandeja de errores
 *   /api/usuarios/*         → gestión de usuarios (administrador)
 *   /api/ia/*               → puente con el módulo de IA
 */
export function crearRutas(db: Db, proveedor: ProveedorCorreo): Router {
  const router = Router();

  // --- Salud del servicio ------------------------------------------------
  router.get(
    '/salud',
    asyncHandler(async (_req, res) => {
      res.status(200).json({
        estado: 'ok',
        servicio: 'tfg-backend',
        version: '1.0.0',
        hora: new Date().toISOString(),
      });
    }),
  );

  // --- Autenticación ------------------------------------------------------
  router.use('/auth', crearRutasAuth(db));

  // --- Ingesta de correo --------------------------------------------------
  router.use('/ingesta', crearRutasIngesta(db, proveedor));

  // --- Tickets -------------------------------------------------------------
  router.use('/tickets', crearRutasTickets(db));

  // --- Catálogos -----------------------------------------------------------
  router.use('/catalogos', crearRutasCatalogos(db));

  // --- Bandeja de mensajes erróneos ---------------------------------------
  router.use(
    '/mensajes-erroneos',
    autenticado(db),
    requiereRol('ADMINISTRADOR'),
    crearRutasErroneos(db),
  );

  // --- Gestión de usuarios (administrador) --------------------------------
  router.use('/usuarios', autenticado(db), requiereRol('ADMINISTRADOR'));
  router.get(
    '/usuarios',
    asyncHandler(async (_req, res) => {
      const { listarUsuarios } = await import('../services/repositorio.referencia.js');
      res.status(200).json({ usuarios: listarUsuarios(db) });
    }),
  );
  router.post(
    '/usuarios',
    validar(
      z.object({
        body: z.object({
          nombre: z.string().min(2, 'El nombre es obligatorio.'),
          correo: z.string().min(3, 'El correo es obligatorio.'),
          rol: z.enum(['ADMINISTRADOR', 'GESTOR']),
          password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres.'),
        }),
      }),
    ),
asyncHandler(async (_req, res) => {
      const servicio = new ServicioAuth(db);
      const datos = datosValidados<{
        body: { nombre: string; correo: string; rol: 'ADMINISTRADOR' | 'GESTOR'; password: string };
      }>(res).body;
      const existente = db
        .prepare('SELECT id FROM usuarios WHERE lower(correo) = lower(?)')
        .get(datos.correo);
      if (existente) {
        throw new ErrorHttp('CORREO_DUPLICADO', 'Ya existe un usuario con ese correo.', 409);
      }
      const usuario = await servicio.crearUsuario(datos);
      res.status(201).json({ usuario });
    }),
  );
  router.patch(
    '/usuarios/:id',
    validar(
      z.object({
        body: z.object({
          nombre: z.string().min(2).optional(),
          correo: z.string().min(3).optional(),
          rol: z.enum(['ADMINISTRADOR', 'GESTOR']).optional(),
          password: z.string().min(6).optional(),
          activo: z.boolean().optional(),
        }),
      }),
    ),
asyncHandler(async (req, res) => {
      const servicio = new ServicioAuth(db);
      const id = Number(req.params['id']);
      const cambios = datosValidados<{
        body: {
          nombre?: string;
          correo?: string;
          rol?: 'ADMINISTRADOR' | 'GESTOR';
          password?: string;
          activo?: boolean;
        };
      }>(res).body;
      const usuario = await servicio.actualizarUsuario(id, cambios);
      if (!usuario) {
        throw new ErrorHttp('NO_ENCONTRADO', 'El usuario no existe.', 404);
      }
      res.status(200).json({ usuario });
    }),
  );
  router.delete(
    '/usuarios/:id',
    asyncHandler(async (req, res) => {
      const servicio = new ServicioAuth(db);
      const id = Number(req.params['id']);
      const usuario = req.usuario!;
      if (usuario.id === id) {
        throw new ErrorHttp(
          'OPERACION_INVALIDA',
          'Un usuario no puede eliminar su propia cuenta.',
          400,
        );
      }
      if (!servicio.eliminarUsuario(id)) {
        throw new ErrorHttp('NO_ENCONTRADO', 'El usuario no existe.', 404);
      }
      res.status(204).send();
    }),
  );

  // --- Puente con el módulo de IA -----------------------------------------
  router.get(
    '/ia/salud',
    asyncHandler(async (_req, res) => {
      const salud = await clienteIA.health();
      res.status(200).json(salud);
    }),
  );
  router.post(
    '/ia/resumir',
    validar(
      z.object({
        body: z.object({
          texto: z.string().min(1, 'El texto a resumir es obligatorio.'),
          modo: z.enum(['breve', 'detallado']).optional(),
        }),
      }),
    ),
asyncHandler(async (_req, res) => {
      const { texto, modo } = datosValidados<{
        body: { texto: string; modo?: 'breve' | 'detallado' };
      }>(res).body;
      const resultado = await clienteIA.resumir(texto, modo);
      if (!resultado.disponible) {
        res.status(503).json({
          error: 'MODULO_IA_NO_DISPONIBLE',
          mensaje: resultado.error ?? 'El módulo de IA no está disponible.',
        });
        return;
      }
      res.status(200).json(resultado.resumen);
    }),
  );

  return router;
}
