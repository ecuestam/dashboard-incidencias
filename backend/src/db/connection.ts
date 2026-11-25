import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { SCHEMA_SQL } from './schema.js';

export type Db = Database.Database;

let instance: Db | null = null;

/**
 * Abre una base de datos SQLite nueva con el esquema aplicado.
 * `:memory:` se usa en los tests; en producción se usa la ruta de `DB_PATH`.
 */
export function openDatabase(path: string): Db {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA_SQL);
  return db;
}

/** Instancia perezosa compartida por toda la aplicación. */
export function getDb(): Db {
  if (!instance) {
    instance = openDatabase(process.env['DB_PATH'] ?? './data/tfg.db');
  }
  return instance;
}

/** Sustituye la instancia global (tests). */
export function setDb(db: Db): void {
  instance = db;
}

export function closeDb(): void {
  instance?.close();
  instance = null;
}

/** Borra el contenido de datos conservando el esquema (tests). */
export function truncateAll(db: Db): void {
  db.exec(`
    DELETE FROM mensajes_erroneos;
    DELETE FROM mensajes;
    DELETE FROM tickets;
    DELETE FROM usuarios;
    DELETE FROM estados;
    DELETE FROM proyectos;
    DELETE FROM sqlite_sequence;
  `);
}
