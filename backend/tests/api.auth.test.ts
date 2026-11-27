import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { authDe, crearAppPruebas, crearDbPruebas } from './helpers/base.js';

/**
 * Pruebas de la API de autenticación (H-31, H-32) y de las rutas protegidas.
 */
describe('API de autenticación', () => {
  let db: Db;
  let app: ReturnType<typeof crearAppPruebas>;

  beforeEach(() => {
    db = crearDbPruebas();
    app = crearAppPruebas(db);
  });

  afterEach(() => {
    db.close();
  });

  it('inicia sesión con credenciales válidas y devuelve el token (H-31)', async () => {
    const respuesta = await request(app)
      .post('/api/auth/login')
      .send({ correo: 'admin@empresa.com', password: 'demo1234' });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.token).toBeTypeOf('string');
    expect(respuesta.body.usuario.correo).toBe('admin@empresa.com');
    expect(respuesta.body.usuario.rol).toBe('ADMINISTRADOR');
    expect(respuesta.body.usuario).not.toHaveProperty('password');
  });

  it('rechaza una contraseña incorrecta con 401 y mensaje (H-31, Figura 6)', async () => {
    const respuesta = await request(app)
      .post('/api/auth/login')
      .send({ correo: 'admin@empresa.com', password: 'incorrecta' });

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.error).toBe('CREDENCIALES_INVALIDAS');
    expect(respuesta.body.mensaje).toContain('Credenciales no válidas');
  });

  it('rechaza un correo no registrado con 401', async () => {
    const respuesta = await request(app)
      .post('/api/auth/login')
      .send({ correo: 'usuario_erroneo@empresa.com', password: 'demo1234' });

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.error).toBe('CREDENCIALES_INVALIDAS');
  });

  it('rechaza un cuerpo incompleto con 400', async () => {
    const respuesta = await request(app).post('/api/auth/login').send({ correo: 'admin@empresa.com' });
    expect(respuesta.status).toBe(400);
    expect(respuesta.body.error).toBe('PAYLOAD_INVALIDO');
  });

  it('devuelve el usuario de la sesión con el token', async () => {
    const respuesta = await request(app)
      .get('/api/auth/me')
      .set('Authorization', authDe(db, 'laura@empresa.com'));

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.usuario.nombre).toBe('Laura');
    expect(respuesta.body.usuario.rol).toBe('GESTOR');
  });

  it('bloquea las rutas protegidas sin token', async () => {
    const respuesta = await request(app).get('/api/tickets');
    expect(respuesta.status).toBe(401);
    expect(respuesta.body.error).toBe('NO_AUTENTICADO');
  });

  it('bloquea las rutas protegidas con un token inválido', async () => {
    const respuesta = await request(app)
      .get('/api/tickets')
      .set('Authorization', 'Bearer token.inventado');
    expect(respuesta.status).toBe(401);
    expect(respuesta.body.error).toBe('TOKEN_INVALIDO');
  });

  it('cierra sesión devolviendo 204', async () => {
    const respuesta = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', authDe(db));
    expect(respuesta.status).toBe(204);
  });

  it('expone el endpoint de salud sin autenticación', async () => {
    const respuesta = await request(app).get('/api/salud');
    expect(respuesta.status).toBe(200);
    expect(respuesta.body.estado).toBe('ok');
  });
});
