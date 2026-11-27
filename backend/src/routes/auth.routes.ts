import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/connection.js';
import { autenticado } from '../middleware/auth.middleware.js';
import { asyncHandler, datosValidados, validar } from '../middleware/error.middleware.js';
import { ServicioAuth } from '../services/auth.service.js';

/**
 * Rutas de autenticación (H-31, H-32).
 * `POST /api/auth/login` es pública; el resto exige token.
 */
export function crearRutasAuth(db: Db): Router {
  const router = Router();
  const servicio = new ServicioAuth(db);

  const esquemaLogin = z.object({
    body: z.object({
      correo: z.string().min(3, 'El correo es obligatorio.'),
      password: z.string().min(1, 'La contraseña es obligatoria.'),
    }),
  });

  router.post(
    '/login',
    validar(esquemaLogin),
    asyncHandler(async (_req, res) => {
      const { correo, password } = datosValidados<{
        body: { correo: string; password: string };
      }>(res).body;
      const sesion = await servicio.login({ correo, password });

      if (!sesion) {
        res.status(401).json({
          error: 'CREDENCIALES_INVALIDAS',
          mensaje: 'Credenciales no válidas. Revisa el correo o la contraseña.',
        });
        return;
      }

      res.status(200).json(sesion);
    }),
  );

  router.get(
    '/me',
    autenticado(db),
    asyncHandler(async (req, res) => {
      res.status(200).json({ usuario: req.usuario });
    }),
  );

  /**
   * Cierre de sesión. El token es sin estado, por lo que el cliente lo
   * descarta; el endpoint existe para que el flujo sea explícito y para
   * dejar constancia en el registro de auditoría del servidor.
   */
  router.post(
    '/logout',
    autenticado(db),
    asyncHandler(async (_req, res) => {
      res.status(204).send();
    }),
  );

  return router;
}
