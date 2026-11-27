import type { Db } from '../db/connection.js';
import type {
  Estado,
  GrupoEstado,
  Proyecto,
  Usuario,
  UsuarioPublico,
} from '../domain/types.js';

/**
 * Acceso a datos de las tablas de referencia (proyectos, estados, usuarios).
 * Se agrupan en un único módulo porque comparten el mismo patrón de lectura
 * simple sobre SQLite y no contienen lógica de negocio propia.
 */

export function listarProyectos(db: Db): Proyecto[] {
  return db
    .prepare('SELECT * FROM proyectos ORDER BY nombre ASC')
    .all() as Proyecto[];
}

export function listarNombresProyectos(db: Db): string[] {
  return (
    db.prepare('SELECT nombre FROM proyectos ORDER BY nombre ASC').all() as Array<{
      nombre: string;
    }>
  ).map((fila) => fila.nombre);
}

export function obtenerProyecto(db: Db, id: number): Proyecto | null {
  return (db.prepare('SELECT * FROM proyectos WHERE id = ?').get(id) as Proyecto) ?? null;
}

export function buscarProyectoPorNombre(db: Db, nombre: string): Proyecto | null {
  return (
    (db
      .prepare('SELECT * FROM proyectos WHERE lower(nombre) = lower(?)')
      .get(nombre) as Proyecto) ?? null
  );
}

export function listarEstados(db: Db): Estado[] {
  return db.prepare('SELECT * FROM estados ORDER BY id ASC').all() as Estado[];
}

export function obtenerEstado(db: Db, id: number): Estado | null {
  return (db.prepare('SELECT * FROM estados WHERE id = ?').get(id) as Estado) ?? null;
}

export function obtenerEstadoPorNombre(db: Db, nombre: string): Estado | null {
  return (
    (db.prepare('SELECT * FROM estados WHERE nombre = ?').get(nombre) as Estado) ?? null
  );
}

export function listarUsuarios(db: Db, soloActivos = false): UsuarioPublico[] {
  const where = soloActivos ? 'WHERE activo = 1' : '';
  const filas = db
    .prepare(
      `SELECT id, nombre, correo, rol, activo, fecha_creacion FROM usuarios ${where} ORDER BY nombre ASC`,
    )
    .all() as UsuarioPublico[];
  return filas;
}

export function obtenerUsuario(db: Db, id: number): Usuario | null {
  return (db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id) as Usuario) ?? null;
}

export function obtenerUsuarioPorCorreo(db: Db, correo: string): Usuario | null {
  return (
    (db
      .prepare('SELECT * FROM usuarios WHERE lower(correo) = lower(?)')
      .get(correo.trim()) as Usuario) ?? null
  );
}

/** Agrupa los estados por el bloque al que pertenecen en los contadores. */
export function agruparPorGrupo(estados: Estado[]): Record<GrupoEstado, number> {
  const conteo: Record<GrupoEstado, number> = {
    ABIERTO: 0,
    EN_PROCESO: 0,
    CERRADO: 0,
  };
  for (const estado of estados) {
    conteo[estado.grupo] += 1;
  }
  return conteo;
}
