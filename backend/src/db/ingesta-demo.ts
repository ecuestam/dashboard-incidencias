import { pathToFileURL } from 'node:url';
import { closeDb, getDb } from './connection.js';
import { sembrarEn } from './seed.js';
import { ProveedorMock } from '../mail/proveedor.mock.js';
import { ServicioIngesta } from '../services/ingesta.service.js';
import { clienteIA } from '../services/ia.service.js';
import { logger } from '../utils/logger.js';

/**
 * Carga el corpus de correos simulados en la base de datos.
 *
 * Es idempotente: si ya existen tickets, no vuelve a insertarlos. Se usa en
 * el arranque del contenedor para que el cuadro de mando se presente con
 * datos desde el primer momento.
 *
 *   npm run ingesta:demo
 */
export async function cargarDemo({ conIA = true }: { conIA?: boolean } = {}): Promise<void> {
  const db = getDb();

  sembrarEn(db);

  const existentes = db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as {
    total: number;
  };
  if (existentes.total > 0) {
    logger.info('La base de datos ya contiene tickets; no se vuelve a cargar el corpus.', {
      tickets: existentes.total,
    });
    // Los mensajes que se guardaron sin resumen (por ejemplo, porque el
    // módulo de IA aún no estaba listo) se completan ahora.
    if (conIA) await completarResumenesPendientes();
    return;
  }

  const proveedor = new ProveedorMock();
  const correos = await proveedor.listar();
  const ingesta = new ServicioIngesta(db);

  let creados = 0;
  let actualizados = 0;
  let errores = 0;

  for (const correo of correos) {
    const resultado = await ingesta.ingerir(correo, { sinIA: !conIA });
    if (resultado.estado === 'CREADO') creados += 1;
    else if (resultado.estado === 'ACTUALIZADO') actualizados += 1;
    else errores += 1;
  }

  const resumenes = conIA
    ? (db.prepare('SELECT COUNT(*) AS total FROM mensajes WHERE resumen_ia IS NOT NULL').get() as {
        total: number;
      }).total
    : 0;

  logger.info('Corpus de demostración cargado', {
    correos: correos.length,
    creados,
    actualizados,
    errores,
    resumenes_ia: resumenes,
    modulo_ia: conIA ? 'solicitado' : 'omitido',
  });

  if (conIA) {
    const salud = await clienteIA.health();
    if (!salud.disponible) {
      logger.warn(
        'El módulo de IA no está disponible: los mensajes se han guardado sin resumen.',
      );
    }
  }
}

/**
 * Genera los resúmenes que falten en los mensajes ya almacenados.
 * Permite que el módulo de IA se incorporate después de la ingesta.
 */
export async function completarResumenesPendientes(): Promise<number> {
  const db = getDb();
  const pendientes = db
    .prepare('SELECT id, cuerpo FROM mensajes WHERE resumen_ia IS NULL ORDER BY id ASC')
    .all() as Array<{ id: number; cuerpo: string }>;

  if (pendientes.length === 0) return 0;

  let completados = 0;
  for (const mensaje of pendientes) {
    const resultado = await clienteIA.resumir(mensaje.cuerpo);
    if (resultado.disponible && resultado.resumen) {
      db.prepare('UPDATE mensajes SET resumen_ia = ?, puntos_clave_ia = ? WHERE id = ?').run(
        resultado.resumen.resumen,
        JSON.stringify(resultado.resumen.puntos_clave),
        mensaje.id,
      );
      completados += 1;
    }
  }

  logger.info('Resúmenes de IA completados', {
    pendientes: pendientes.length,
    completados,
  });
  return completados;
}

const invocadoDirectamente =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invocadoDirectamente) {
  try {
    await cargarDemo({ conIA: process.env['CARGA_DEMO_CON_IA'] !== 'false' });
    closeDb();
  } catch (error) {
    logger.error('Error cargando el corpus de demostración', (error as Error).message);
    process.exit(1);
  }
}
