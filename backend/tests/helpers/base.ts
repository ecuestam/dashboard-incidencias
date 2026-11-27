import { openDatabase, type Db } from '../../src/db/connection.js';
import { sembrarEn } from '../../src/db/seed.js';
import { crearAplicacion } from '../../src/app.js';
import { ProveedorMock } from '../../src/mail/proveedor.mock.js';
import { ServicioAuth } from '../../src/services/auth.service.js';
import type { Express } from 'express';
import { resolve } from 'node:path';

/** Utilidades compartidas por la batería de tests del backend. */

export const RUTA_FIXTURES = resolve('src/mocks/emails/credenciales.json');

/** Base de datos en memoria con el esquema y los datos iniciales aplicados. */
export function crearDbPruebas(): Db {
  const db = openDatabase(':memory:');
  sembrarEn(db);
  return db;
}

/** Aplicación Express sobre una base de datos de pruebas. */
export function crearAppPruebas(db: Db): Express {
  return crearAplicacion(db, new ProveedorMock(RUTA_FIXTURES));
}

/** Token JWT válido para el usuario indicado (admin por defecto). */
export function tokenDe(db: Db, correo = 'admin@empresa.com'): string {
  const servicio = new ServicioAuth(db);
  const usuario = db
    .prepare('SELECT * FROM usuarios WHERE correo = ?')
    .get(correo) as Parameters<typeof servicio.emitirToken>[0];
  return servicio.emitirToken(usuario);
}

/** Cabecera de autorización con el token del usuario indicado. */
export function authDe(db: Db, correo = 'admin@empresa.com'): string {
  return `Bearer ${tokenDe(db, correo)}`;
}
