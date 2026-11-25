import { pathToFileURL } from 'node:url';
import { closeDb, getDb, openDatabase } from './connection.js';
import { SCHEMA_SQL } from './schema.js';
import { logger } from '../utils/logger.js';

/**
 * Aplicación del esquema y, opcionalmente, reinicio de la base de datos.
 *
 *   npm run migrate          → crea el esquema si no existe
 *   npm run migrate -- --reset → borra el fichero y lo vuelve a crear
 */
export function migrar({ reset = false }: { reset?: boolean } = {}): void {
  const ruta = process.env['DB_PATH'] ?? './data/tfg.db';

  if (reset) {
    logger.info('Reiniciando la base de datos', { ruta });
    closeDb();
    const db = openDatabase(ruta);
    db.close();
    return;
  }

  const db = getDb();
  db.exec(SCHEMA_SQL);
  logger.info('Esquema aplicado correctamente', { ruta });
}

const invocadoDirectamente =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (invocadoDirectamente) {
  try {
    migrar({ reset: process.argv.includes('--reset') });
    closeDb();
  } catch (error) {
    logger.error('Error aplicando el esquema', (error as Error).message);
    process.exit(1);
  }
}
