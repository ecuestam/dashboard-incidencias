import cors from 'cors';
import express, { type Express } from 'express';
import type { Db } from './db/connection.js';
import { getConfig } from './config/env.js';
import { manejadorErrores } from './middleware/error.middleware.js';
import type { ProveedorCorreo } from './mail/proveedor.correo.js';
import { crearRutas } from './routes/index.js';

/**
 * Fábrica de la aplicación Express.
 *
 * Se separa de `index.ts` para poder instanciar la aplicación en los tests
 * sin abrir un puerto de escucha.
 */
export function crearAplicacion(db: Db, proveedor: ProveedorCorreo): Express {
  const config = getConfig();
  const app = express();

  app.disable('x-powered-by');

  // El endpoint de ingesta acepta JSON y URL-encoded (RF1).
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.use(
    cors({
      origin: config.corsOrigins.includes('*') ? true : config.corsOrigins,
      credentials: true,
    }),
  );

  app.use('/api', crearRutas(db, proveedor));

  app.use((_req, res) => {
    res.status(404).json({ error: 'RUTA_NO_ENCONTRADA', mensaje: 'La ruta no existe.' });
  });

  app.use(manejadorErrores);

  return app;
}
