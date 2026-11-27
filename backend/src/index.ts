import { getConfig } from './config/env.js';
import { crearAplicacion } from './app.js';
import { closeDb, getDb } from './db/connection.js';
import type { ProveedorCorreo } from './mail/proveedor.correo.js';
import { ProveedorGmail } from './mail/proveedor.gmail.js';
import { ProveedorMock } from './mail/proveedor.mock.js';
import { logger } from './utils/logger.js';

/**
 * Punto de entrada del backend.
 *
 * Selecciona el proveedor de correo según la configuración:
 *   MAIL_PROVIDER=mock  → proveedor simulado (por defecto, uso académico)
 *   MAIL_PROVIDER=gmail → API real de Gmail (requiere credenciales OAuth)
 */
function crearProveedor(): ProveedorCorreo {
  const config = getConfig();
  if (config.mailProvider === 'gmail') {
    if (!config.gmail.clientId || !config.gmail.clientSecret) {
      logger.warn(
        'MAIL_PROVIDER=gmail sin credenciales. Se usará el proveedor simulado.',
      );
      return new ProveedorMock();
    }
    logger.info('Proveedor de correo: Gmail (API v1)');
    return new ProveedorGmail();
  }
  logger.info('Proveedor de correo: simulado (mock)');
  return new ProveedorMock();
}

function main(): void {
  const config = getConfig();
  const db = getDb();
  const app = crearAplicacion(db, crearProveedor());

  const servidor = app.listen(config.port, config.host, () => {
    logger.info(`Backend escuchando en http://${config.host}:${config.port}`, {
      entorno: config.nodeEnv,
      base_datos: config.dbPath,
      zona_horaria: config.timezone,
    });
  });

  const cerrar = (senal: string) => {
    logger.info(`Señal ${senal} recibida, cerrando el servidor…`);
    servidor.close(() => {
      closeDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => cerrar('SIGINT'));
  process.on('SIGTERM', () => cerrar('SIGTERM'));
}

main();
