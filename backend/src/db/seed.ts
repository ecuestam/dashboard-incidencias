import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { closeDb, getDb, type Db } from './connection.js';
import { ESTADOS_INICIALES } from './schema.js';
import { logger } from '../utils/logger.js';

/**
 * Datos iniciales de la aplicación: estados, proyectos, usuarios y una
 * colección de tickets coherente con los prototipos del plan de trabajo
 * (Figuras 7 a 13).
 *
 *   npm run seed
 */

export const USUARIOS_DEMO = [
  { nombre: 'Administrador', correo: 'admin@empresa.com', rol: 'ADMINISTRADOR' as const },
  { nombre: 'Laura', correo: 'laura@empresa.com', rol: 'GESTOR' as const },
  { nombre: 'Carlos', correo: 'carlos@empresa.com', rol: 'GESTOR' as const },
  { nombre: 'María', correo: 'maria@empresa.com', rol: 'GESTOR' as const },
  { nombre: 'Víctor', correo: 'victor@empresa.com', rol: 'GESTOR' as const },
];

export const PASSWORD_DEMO = 'demo1234';

export const PROYECTOS_DEMO = [
  { nombre: 'Proyecto Alfa', descripcion: 'Pasarela de pago y checkout web.' },
  { nombre: 'Proyecto Beta', descripcion: 'Notificaciones push en dispositivos móviles.' },
  { nombre: 'Proyecto Gamma', descripcion: 'Portal de clientes y autogestión.' },
  { nombre: 'Proyecto Delta', descripcion: 'Sincronización con la BBDD en proceso nocturno.' },
  { nombre: 'Proyecto Epsilon', descripcion: 'Gestión de usuarios y roles.' },
];

export function sembrar(): void {
  sembrarEn(getDb());
}

/** Aplica los datos iniciales sobre una base de datos concreta. */
export function sembrarEn(db: Db): void {
  const insertarEstado = db.prepare(
    'INSERT OR IGNORE INTO estados (nombre, codigo_color, grupo) VALUES (?, ?, ?)',
  );
  for (const estado of ESTADOS_INICIALES) {
    insertarEstado.run(estado.nombre, estado.codigo_color, estado.grupo);
  }

  const insertarProyecto = db.prepare(
    'INSERT OR IGNORE INTO proyectos (nombre, descripcion) VALUES (?, ?)',
  );
  for (const proyecto of PROYECTOS_DEMO) {
    insertarProyecto.run(proyecto.nombre, proyecto.descripcion);
  }

  const hash = bcrypt.hashSync(PASSWORD_DEMO, 10);
  const insertarUsuario = db.prepare(
    `INSERT OR IGNORE INTO usuarios (nombre, correo, rol, password, activo)
     VALUES (?, ?, ?, ?, 1)`,
  );
  for (const usuario of USUARIOS_DEMO) {
    insertarUsuario.run(usuario.nombre, usuario.correo, usuario.rol, hash);
  }

  const total = db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as { total: number };

  logger.info('Datos iniciales aplicados', {
    estados: ESTADOS_INICIALES.length,
    proyectos: PROYECTOS_DEMO.length,
    usuarios: USUARIOS_DEMO.length,
    tickets_existentes: total.total,
  });
}

const invocadoDirectamente =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (invocadoDirectamente) {
  try {
    sembrar();
    closeDb();
  } catch (error) {
    logger.error('Error aplicando los datos iniciales', (error as Error).message);
    process.exit(1);
  }
}
