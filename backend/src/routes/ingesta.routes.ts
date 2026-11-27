import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { getConfig } from '../config/env.js';
import type { Db } from '../db/connection.js';
import { asyncHandler, datosValidados, ErrorHttp, validar } from '../middleware/error.middleware.js';
import type { CorreoEntrada } from '../domain/types.js';
import { ProveedorGmail } from '../mail/proveedor.gmail.js';
import type { ProveedorCorreo } from '../mail/proveedor.correo.js';
import { ServicioErroneos } from '../services/erroneo.service.js';
import { ServicioIngesta } from '../services/ingesta.service.js';
import { logger } from '../utils/logger.js';

/**
 * Rutas de ingesta de correo (RF1 · H-01, H-02, H-03, H-04, H-09).
 *
 * `POST /api/ingesta` es el punto de enlace público (webhook) que acepta
 * el payload en **JSON o URL-encoded** y responde 201 Created. Si el
 * payload no cumple el formato esperado responde 400 Bad Request sin
 * alterar la base de datos (H-04).
 *
 * `POST /api/ingesta/mock` ejecuta el proveedor de correo simulado, que es
 * el mecanismo de pruebas utilizado en el proyecto.
 */

/** Esquema del correo entrante. Los campos mínimos son remitente, asunto y cuerpo. */
export const esquemaCorreo = z.object({
  remitente_email: z.string().min(3, 'El remitente es obligatorio.'),
  remitente_nombre: z.string().nullish(),
  asunto: z.string().min(1, 'El asunto es obligatorio.'),
  cuerpo: z.string().min(1, 'El cuerpo del correo es obligatorio.'),
  fecha: z.string().nullish(),
  proyecto: z.string().nullish(),
  etiquetas: z.array(z.string()).nullish(),
  asignado_email: z.string().nullish(),
  identificador_ticket: z.string().nullish(),
  message_id: z.string().nullish(),
});

/**
 * Comprueba la clave compartida de la ingesta cuando está configurada.
 * Si `INGESTA_API_KEY` está vacía el endpoint queda abierto (entorno de
 * desarrollo); en producción se recomienda configurarla.
 */
export function comprobarClaveIngesta(req: Request, res: Response, next: NextFunction): void {
  const clave = getConfig().ingestaApiKey;
  if (!clave) {
    next();
    return;
  }
  const claveRecibida = req.headers['x-api-key'];
  if (claveRecibida !== clave) {
    res.status(401).json({
      error: 'CLAVE_INVALIDA',
      mensaje: 'La clave de la API de ingesta no es válida.',
    });
    return;
  }
  next();
}

export function crearRutasIngesta(db: Db, proveedor: ProveedorCorreo): Router {
  const router = Router();
  const ingesta = new ServicioIngesta(db);

  const esquemaBody = z.object({ body: esquemaCorreo });
  const esquemaLote = z.object({
    body: z.object({
      correos: z.array(esquemaCorreo).min(1, 'Debe incluirse al menos un correo.'),
    }),
  });

  // --- Ingesta de un correo (webhook / POST) -----------------------------
  router.post(
    '/',
    comprobarClaveIngesta,
    validar(esquemaBody),
    asyncHandler(async (_req, res) => {
      const correo = datosValidados<{ body: CorreoEntrada }>(res).body;
      const resultado = await ingesta.ingerir(correo);

      if (resultado.estado === 'ERROR') {
        // El correo es sintácticamente válido pero no clasificable (H-09).
        res.status(202).json(resultado);
        return;
      }

      res.status(201).json(resultado);
    }),
  );

  // --- Ingesta de un lote de correos -------------------------------------
  router.post(
    '/lote',
    comprobarClaveIngesta,
    validar(esquemaLote),
    asyncHandler(async (_req, res) => {
      const { correos } = datosValidados<{ body: { correos: CorreoEntrada[] } }>(res).body;
      const resultados = [];
      for (const correo of correos) {
        resultados.push(await ingesta.ingerir(correo));
      }
      const creados = resultados.filter((r) => r.estado === 'CREADO').length;
      const actualizados = resultados.filter((r) => r.estado === 'ACTUALIZADO').length;
      const errores = resultados.filter((r) => r.estado === 'ERROR').length;

      res.status(201).json({
        total: correos.length,
        creados,
        actualizados,
        errores,
        resultados,
      });
    }),
  );

  // --- Ejecución del proveedor simulado (mock) ---------------------------
  router.post(
    '/mock',
    asyncHandler(async (req, res) => {
      const cuerpo = (req.body ?? {}) as { limite?: number; desde?: string; sinIA?: boolean };
      const limite = cuerpo.limite;
      const desde = cuerpo.desde ?? null;
      const sinIA = cuerpo.sinIA === true;

      const correos = await proveedor.listar({
        limite: typeof limite === 'number' ? limite : undefined,
        desde,
      });

      const resultados = [];
      for (const correo of correos) {
        resultados.push(await ingesta.ingerir(correo, { sinIA }));
      }

      const creados = resultados.filter((r) => r.estado === 'CREADO').length;
      const actualizados = resultados.filter((r) => r.estado === 'ACTUALIZADO').length;
      const errores = resultados.filter((r) => r.estado === 'ERROR').length;

      logger.info('Ingesta simulada completada', { creados, actualizados, errores });

      res.status(201).json({
        proveedor: proveedor.nombre,
        total: correos.length,
        creados,
        actualizados,
        errores,
        resultados,
      });
    }),
  );

  // --- Proveedor de correo real (Gmail) ----------------------------------
  router.get(
    '/gmail/autorizar',
    asyncHandler(async (_req, res) => {
      if (getConfig().mailProvider !== 'gmail') {
        throw new ErrorHttp(
          'PROVEEDOR_NO_DISPONIBLE',
          'El proveedor Gmail está desactivado. Usa MAIL_PROVIDER=mock en desarrollo.',
          409,
        );
      }
      const gmail = new ProveedorGmail();
      res.status(200).json({ url: gmail.obtenerUrlAutorizacion() });
    }),
  );

  router.post(
    '/gmail/callback',
    asyncHandler(async (req, res) => {
      const cuerpoCallback = (req.body ?? {}) as { code?: string };
      const codigo = String(cuerpoCallback.code ?? '');
      if (!codigo) {
        throw new ErrorHttp('CODIGO_AUSENTE', 'No se ha recibido el código de autorización.', 400);
      }
      const gmail = new ProveedorGmail();
      await gmail.canjearCodigo(codigo);
      res.status(200).json({ estado: 'autorizado' });
    }),
  );

  return router;
}

/** Rutas de la bandeja de mensajes erróneos (H-03, H-09). */
export function crearRutasErroneos(db: Db): Router {
  const router = Router();
  const servicio = new ServicioErroneos(db);
  const ingesta = new ServicioIngesta(db);

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const soloSinRevisar = req.query['pendientes'] === 'true';
      res.status(200).json({ mensajes: servicio.listar(soloSinRevisar) });
    }),
  );

  router.post(
    '/:id/revisar',
    asyncHandler(async (req, res) => {
      const id = Number(req.params['id']);
      const mensaje = servicio.marcarRevisado(id, true);
      if (!mensaje) {
        throw new ErrorHttp('NO_ENCONTRADO', 'El mensaje no existe.', 404);
      }
      res.status(200).json({ mensaje });
    }),
  );

  router.post(
    '/:id/reintentar',
    asyncHandler(async (req, res) => {
      const id = Number(req.params['id']);
      const resultado = await servicio.reintentar(id, (correo) => ingesta.ingerir(correo));
      if (!resultado) {
        throw new ErrorHttp('NO_ENCONTRADO', 'El mensaje no existe.', 404);
      }
      servicio.cerrarSiResuelto(id, resultado);
      res.status(200).json({ resultado });
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params['id']);
      if (!servicio.eliminar(id)) {
        throw new ErrorHttp('NO_ENCONTRADO', 'El mensaje no existe.', 404);
      }
      res.status(204).send();
    }),
  );

  return router;
}
