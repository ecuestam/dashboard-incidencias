import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { crearAppPruebas, crearDbPruebas } from './helpers/base.js';

/**
 * Pruebas del módulo de ingesta (RF1 · H-01 … H-04, H-09, H-10).
 */
describe('API de ingesta de correo', () => {
  let db: Db;
  let app: ReturnType<typeof crearAppPruebas>;

  const correoValido = {
    remitente_email: 'cliente@empresa.com',
    remitente_nombre: 'Cliente Externo',
    asunto: '[INC-9001] Fallo en la pasarela de pago',
    cuerpo: 'Buenos días,\n\nEl pago falla con tarjeta VISA.\n\nSaludos',
    fecha: '2026-10-18T12:30:00+02:00',
    proyecto: 'Proyecto Alfa',
  };

  beforeEach(() => {
    db = crearDbPruebas();
    app = crearAppPruebas(db);
  });

  afterEach(() => {
    db.close();
  });

  it('acepta un correo JSON y responde 201 Created (H-01)', async () => {
    const respuesta = await request(app).post('/api/ingesta').send(correoValido);

    expect(respuesta.status).toBe(201);
    expect(respuesta.body.estado).toBe('CREADO');
    expect(respuesta.body.identificador_ticket).toBe('INC-9001');
    expect(respuesta.body.proyecto).toBe('Proyecto Alfa');
    expect(respuesta.body.estado_ticket).toBe('Abierto');
  });

  it('acepta un correo en formato URL-encoded (RF1)', async () => {
    const respuesta = await request(app)
      .post('/api/ingesta')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send(
        new URLSearchParams({
          remitente_email: 'cliente@empresa.com',
          asunto: '[REQ-9002] Nueva funcionalidad',
          cuerpo: 'Solicitud de mejora',
          proyecto: 'Proyecto Beta',
        }).toString(),
      );

    expect(respuesta.status).toBe(201);
    expect(respuesta.body.estado).toBe('CREADO');
    expect(respuesta.body.identificador_ticket).toBe('REQ-9002');
    expect(respuesta.body.estado_ticket).toBe('Abierto');
  });

  it('rechaza un payload mal formado con 400 sin alterar la base de datos (H-04)', async () => {
    const antes = (
      db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as { total: number }
    ).total;

    const respuesta = await request(app).post('/api/ingesta').send({ asunto: 'sin remitente' });

    expect(respuesta.status).toBe(400);
    expect(respuesta.body.error).toBe('PAYLOAD_INVALIDO');
    expect(respuesta.body.detalle.length).toBeGreaterThan(0);

    const despues = (
      db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as { total: number }
    ).total;
    expect(despues).toBe(antes);
  });

  it('rechaza un cuerpo JSON corrupto con 400', async () => {
    const respuesta = await request(app)
      .post('/api/ingesta')
      .set('Content-Type', 'application/json')
      .send('{"remitente_email": "roto"');

    expect(respuesta.status).toBe(400);
  });

  it('aísla en la bandeja de errores un correo sin proyecto conocido (H-03)', async () => {
    const respuesta = await request(app)
      .post('/api/ingesta')
      .send({ ...correoValido, proyecto: 'Proyecto Omega' });

    expect(respuesta.status).toBe(202);
    expect(respuesta.body.estado).toBe('ERROR');
    expect(respuesta.body.motivo_error).toContain('proyecto');

    const errores = db.prepare('SELECT * FROM mensajes_erroneos').all() as Array<{
      motivo_error: string;
    }>;
    expect(errores).toHaveLength(1);
    expect(errores[0].motivo_error).toContain('proyecto');
  });

  it('aísla en la bandeja de errores un correo sin identificador de ticket (H-09)', async () => {
    const respuesta = await request(app)
      .post('/api/ingesta')
      .send({
        ...correoValido,
        asunto: 'Aviso general de mantenimiento',
        cuerpo: 'Informamos de una ventana de mantenimiento.',
        identificador_ticket: null,
      });

    expect(respuesta.status).toBe(202);
    expect(respuesta.body.estado).toBe('ERROR');
    expect(respuesta.body.motivo_error).toContain('identificador');
  });

  it('añade el correo al historial si el ticket ya existe (H-10)', async () => {
    const primera = await request(app).post('/api/ingesta').send(correoValido);
    expect(primera.body.estado).toBe('CREADO');

    const segunda = await request(app)
      .post('/api/ingesta')
      .send({
        ...correoValido,
        asunto: 'Re: [INC-9001] Fallo en la pasarela de pago',
        cuerpo: 'Estamos trabajando en la revisión del contrato con la pasarela.',
        fecha: '2026-10-19T09:00:00+02:00',
      });

    expect(segunda.status).toBe(201);
    expect(segunda.body.estado).toBe('ACTUALIZADO');
    expect(segunda.body.ticket_id).toBe(primera.body.ticket_id);

    const tickets = db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as { total: number };
    expect(tickets.total).toBe(1);

    const mensajes = db
      .prepare('SELECT COUNT(*) AS total FROM mensajes WHERE ticket_id = ?')
      .get(primera.body.ticket_id) as { total: number };
    expect(mensajes.total).toBe(2);
  });

  it('actualiza el estado del ticket con el último mensaje recibido', async () => {
    await request(app).post('/api/ingesta').send(correoValido);

    await request(app)
      .post('/api/ingesta')
      .send({
        ...correoValido,
        cuerpo: 'Tras comprobar las pruebas, procedemos al cierre definitivo de la incidencia.',
        fecha: '2026-10-20T10:00:00+02:00',
      });

    const ticket = db.prepare('SELECT estado_id FROM tickets').get() as { estado_id: number };
    const estado = db
      .prepare('SELECT nombre FROM estados WHERE id = ?')
      .get(ticket.estado_id) as { nombre: string };
    expect(estado.nombre).toBe('Cerrado');
  });

  it('procesa el corpus simulado completo con el proveedor mock', async () => {
    const respuesta = await request(app).post('/api/ingesta/mock').send({ sinIA: true });

    expect(respuesta.status).toBe(201);
    expect(respuesta.body.total).toBe(33);
    expect(respuesta.body.creados).toBeGreaterThan(0);
    expect(respuesta.body.actualizados).toBeGreaterThan(0);
    expect(respuesta.body.errores).toBe(2);

    const tickets = db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as { total: number };
    expect(tickets.total).toBe(respuesta.body.creados);
  });

  it('es idempotente: reprocesar el corpus no duplica tickets', async () => {
    await request(app).post('/api/ingesta/mock').send({ sinIA: true });
    const despuesPrimera = db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as {
      total: number;
    };

    await request(app).post('/api/ingesta/mock').send({ sinIA: true });
    const despuesSegunda = db.prepare('SELECT COUNT(*) AS total FROM tickets').get() as {
      total: number;
    };

    expect(despuesSegunda.total).toBe(despuesPrimera.total);
  });

  it('registra la fecha en formato YYYY-MM-DD HH:mm (H-07)', async () => {
    const respuesta = await request(app).post('/api/ingesta').send(correoValido);
    const mensaje = db
      .prepare('SELECT fecha_recepcion FROM mensajes WHERE id = ?')
      .get(respuesta.body.mensaje_id) as { fecha_recepcion: string };

    expect(mensaje.fecha_recepcion).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(mensaje.fecha_recepcion).toBe('2026-10-18 12:30');
  });

  it('acepta un lote de correos', async () => {
    const respuesta = await request(app)
      .post('/api/ingesta/lote')
      .send({ correos: [correoValido, { ...correoValido, asunto: '[INC-9003]Otro fallo' }] });

    expect(respuesta.status).toBe(201);
    expect(respuesta.body.total).toBe(2);
    expect(respuesta.body.creados).toBe(2);
  });
});
