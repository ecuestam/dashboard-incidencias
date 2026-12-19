import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { identificadoresEnOrden } from '../src/domain/numero-ticket.js';
import { reservarSiguienteIdentificador } from '../src/services/ticket.service.js';
import { authDe, crearAppPruebas, crearDbPruebas } from './helpers/base.js';

/** Número público que forma `/api/tickets/<número>`. */
function numeroPublico(identificador: string): string {
  return String(Number(identificador.split('-')[1]));
}

/**
 * Pruebas del cuadro de mando: filtros multicriterio, detalle, exportación
 * y control de acceso por rol (RF3, RF5, RF6 · H-11 … H-35).
 */
describe('API de tickets y filtros multicriterio', () => {
  let db: Db;
  let app: ReturnType<typeof crearAppPruebas>;
  let admin: string;
  let gestor: string;

  beforeEach(async () => {
    db = crearDbPruebas();
    app = crearAppPruebas(db);
    admin = authDe(db, 'admin@empresa.com');
    gestor = authDe(db, 'laura@empresa.com');
    await request(app).post('/api/ingesta/mock').send({ sinIA: true });
  });

  afterEach(() => {
    db.close();
  });

  it('devuelve el listado de tickets agrupable por proyecto (RF3)', async () => {
    const respuesta = await request(app).get('/api/tickets').set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.total).toBeGreaterThan(10);
    expect(respuesta.body.tickets[0]).toHaveProperty('proyecto_nombre');
    expect(respuesta.body.tickets[0]).toHaveProperty('estado_color');
    expect(respuesta.body.tickets[0]).toHaveProperty('estado_grupo');
  });

  it('filtra por proyecto (H-19)', async () => {
    const proyectos = db.prepare('SELECT id, nombre FROM proyectos').all() as Array<{
      id: number;
      nombre: string;
    }>;
    const alfa = proyectos.find((p) => p.nombre === 'Proyecto Alfa')!;

    const respuesta = await request(app)
      .get(`/api/tickets?proyectoId=${alfa.id}`)
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.tickets.length).toBeGreaterThan(0);
    for (const ticket of respuesta.body.tickets) {
      expect(ticket.proyecto_nombre).toBe('Proyecto Alfa');
    }
  });

  it('agrupa En proceso y Pendiente en el filtro de estado', async () => {
    const tickets = db.prepare('SELECT id FROM tickets ORDER BY id ASC LIMIT 2').all() as Array<{
      id: number;
    }>;
    const enProceso = db.prepare("SELECT id FROM estados WHERE nombre = 'En proceso'").get() as {
      id: number;
    };
    const pendiente = db.prepare("SELECT id FROM estados WHERE nombre = 'Pendiente'").get() as {
      id: number;
    };
    const actualizar = db.prepare('UPDATE tickets SET estado_id = ? WHERE id = ?');
    actualizar.run(enProceso.id, tickets[0].id);
    actualizar.run(pendiente.id, tickets[1].id);

    const respuesta = await request(app)
      .get('/api/tickets?grupo=EN_PROCESO&tamano=200')
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    const nombres = respuesta.body.tickets.map((t: { estado_nombre: string }) => t.estado_nombre);
    expect(nombres).toContain('En proceso');
    expect(nombres).toContain('Pendiente');
    for (const ticket of respuesta.body.tickets) {
      expect(ticket.estado_grupo).toBe('EN_PROCESO');
      expect(['En proceso', 'Pendiente']).toContain(ticket.estado_nombre);
    }
  });

  it('agrupa Resuelto y Cerrado en el filtro de estado', async () => {
    const tickets = db.prepare('SELECT id FROM tickets ORDER BY id ASC LIMIT 2').all() as Array<{
      id: number;
    }>;
    const resuelto = db.prepare("SELECT id FROM estados WHERE nombre = 'Resuelto'").get() as {
      id: number;
    };
    const cerrado = db.prepare("SELECT id FROM estados WHERE nombre = 'Cerrado'").get() as {
      id: number;
    };
    const actualizar = db.prepare('UPDATE tickets SET estado_id = ? WHERE id = ?');
    actualizar.run(resuelto.id, tickets[0].id);
    actualizar.run(cerrado.id, tickets[1].id);

    const respuesta = await request(app)
      .get('/api/tickets?grupo=CERRADO&tamano=200')
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    const nombres = respuesta.body.tickets.map((t: { estado_nombre: string }) => t.estado_nombre);
    expect(nombres).toContain('Resuelto');
    expect(nombres).toContain('Cerrado');
    for (const ticket of respuesta.body.tickets) {
      expect(ticket.estado_grupo).toBe('CERRADO');
      expect(['Resuelto', 'Cerrado']).toContain(ticket.estado_nombre);
    }
  });

  it('filtra por estado (H-20)', async () => {
    const cerrado = db
      .prepare("SELECT id FROM estados WHERE nombre = 'Cerrado'")
      .get() as { id: number };

    const respuesta = await request(app)
      .get(`/api/tickets?estadoId=${cerrado.id}`)
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.tickets.length).toBeGreaterThan(0);
    for (const ticket of respuesta.body.tickets) {
      expect(ticket.estado_nombre).toBe('Cerrado');
    }
  });

  it('filtra por rango de fechas (H-21)', async () => {
    const respuesta = await request(app)
      .get('/api/tickets?desde=2026-10-18&hasta=2026-10-19')
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    for (const ticket of respuesta.body.tickets) {
      expect(ticket.fecha_actualizacion >= '2026-10-18 00:00').toBe(true);
      expect(ticket.fecha_actualizacion <= '2026-10-19 23:59').toBe(true);
    }
  });

  it('busca por asunto o identificador (H-22)', async () => {
    const respuesta = await request(app)
      .get('/api/tickets?q=INC-2099')
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.tickets.length).toBeGreaterThan(0);
    expect(
      respuesta.body.tickets.some((t: { identificador_ticket: string }) => t.identificador_ticket === 'INC-2099'),
    ).toBe(true);
  });

  it('intersecta varios criterios a la vez (H-23)', async () => {
    const proyecto = db
      .prepare("SELECT id FROM proyectos WHERE nombre = 'Proyecto Beta'")
      .get() as { id: number };
    const enProceso = db
      .prepare("SELECT id FROM estados WHERE nombre = 'En proceso'")
      .get() as { id: number };

    const respuesta = await request(app)
      .get(`/api/tickets?proyectoId=${proyecto.id}&estadoId=${enProceso.id}`)
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    for (const ticket of respuesta.body.tickets) {
      expect(ticket.proyecto_nombre).toBe('Proyecto Beta');
      expect(ticket.estado_nombre).toBe('En proceso');
    }
  });

  it('filtra por tickets sin asignar (H-19, Figura 10)', async () => {
    const respuesta = await request(app)
      .get('/api/tickets?asignadoId=sin_asignar')
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    for (const ticket of respuesta.body.tickets) {
      expect(ticket.usuario_id).toBeNull();
    }
  });

  it('ordena por fecha de última actividad (H-14)', async () => {
    const respuesta = await request(app)
      .get('/api/tickets?orden=fecha_actualizacion&dir=desc')
      .set('Authorization', admin);

    const fechas = respuesta.body.tickets.map(
      (t: { fecha_actualizacion: string }) => t.fecha_actualizacion,
    );
    const ordenadas = [...fechas].sort().reverse();
    expect(fechas).toEqual(ordenadas);
  });

  it('devuelve el detalle con el historial completo de mensajes (H-26, H-27)', async () => {
    const listado = await request(app).get('/api/tickets').set('Authorization', admin);
    const ticket = listado.body.tickets.find(
      (t: { identificador_ticket: string }) => t.identificador_ticket === 'INC-1042',
    );
    expect(ticket).toBeDefined();

    const detalle = await request(app)
      .get('/api/tickets/1042')
      .set('Authorization', admin);

    expect(detalle.status).toBe(200);
    expect(detalle.body.ticket.identificador_ticket).toBe('INC-1042');
    expect(detalle.body.mensajes.length).toBe(3);
    expect(detalle.body.mensajes[0]).toHaveProperty('remitente_email');
    expect(detalle.body.mensajes[0]).toHaveProperty('cuerpo');
  });

  it('ordena cronológicamente los mensajes del historial (H-27)', async () => {
    const listado = await request(app).get('/api/tickets').set('Authorization', admin);
    const ticket = listado.body.tickets.find(
      (t: { identificador_ticket: string }) => t.identificador_ticket === 'INC-1042',
    );
    expect(ticket).toBeDefined();

    const detalle = await request(app)
      .get('/api/tickets/1042')
      .set('Authorization', admin);

    const fechas = detalle.body.mensajes.map((m: { fecha_recepcion: string }) => m.fecha_recepcion);
    expect(fechas).toEqual([...fechas].sort());
  });

  it('marca los mensajes como vistos al abrir el detalle (H-16)', async () => {
    const listado = await request(app).get('/api/tickets').set('Authorization', admin);
    const ticket = listado.body.tickets.find(
      (t: { identificador_ticket: string }) => t.identificador_ticket === 'INC-1042',
    );
    expect(ticket.mensajes_nuevos).toBe(3);

    await request(app).get('/api/tickets/1042').set('Authorization', admin);

    const despues = await request(app).get('/api/tickets').set('Authorization', admin);
    const mismo = despues.body.tickets.find(
      (t: { id: number }) => t.id === ticket.id,
    );
    expect(mismo.mensajes_nuevos).toBe(0);
  });

  it('abre el detalle por el número de ticket, sin el prefijo', async () => {
    const detalle = await request(app).get('/api/tickets/1047').set('Authorization', admin);

    expect(detalle.status).toBe(200);
    expect(detalle.body.ticket.identificador_ticket).toBe('INC-1047');
  });

  it('acepta el número con ceros a la izquierda', async () => {
    const detalle = await request(app).get('/api/tickets/01047').set('Authorization', admin);

    expect(detalle.status).toBe(200);
    expect(detalle.body.ticket.identificador_ticket).toBe('INC-1047');
  });

  it('devuelve 404 para un ticket inexistente', async () => {
    const respuesta = await request(app).get('/api/tickets/99999').set('Authorization', admin);
    expect(respuesta.status).toBe(404);
    expect(respuesta.body.error).toBe('NO_ENCONTRADO');
  });

  it('exporta el listado filtrado a CSV (H-35)', async () => {
    const respuesta = await request(app)
      .get('/api/tickets/export.csv?proyectoId=1')
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers['content-type']).toContain('text/csv');
    expect(respuesta.headers['content-disposition']).toContain('attachment');

    const lineas = respuesta.text.trim().split('\r\n');
    expect(lineas.length).toBeGreaterThan(1);
    expect(lineas[0]).toContain('Identificador');
    expect(lineas[0]).toContain('Proyecto');
  });

  it('rechaza la exportación CSV sin token de sesión', async () => {
    const respuesta = await request(app).get('/api/tickets/export.csv');

    expect(respuesta.status).toBe(401);
    expect(respuesta.body.error).toBe('NO_AUTENTICADO');
    expect(respuesta.headers['content-type']).toContain('application/json');
  });

  it('expone las estadísticas globales de los contadores (H-13)', async () => {
    const respuesta = await request(app).get('/api/catalogos/estadisticas').set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.por_grupo).toHaveProperty('ABIERTO');
    expect(respuesta.body.por_grupo).toHaveProperty('EN_PROCESO');
    expect(respuesta.body.por_grupo).toHaveProperty('CERRADO');
    expect(respuesta.body.mensajes_erroneos).toBe(2);
  });

  it('expone los catálogos de proyectos y estados', async () => {
    const proyectos = await request(app).get('/api/catalogos/proyectos').set('Authorization', admin);
    const estados = await request(app).get('/api/catalogos/estados').set('Authorization', admin);

    expect(proyectos.body.proyectos).toHaveLength(5);
    expect(estados.body.estados).toHaveLength(5);
    expect(estados.body.estados[0]).toHaveProperty('codigo_color');
    expect(estados.body.estados[0]).toHaveProperty('grupo');
  });

  it('permite al administrador asignar un ticket', async () => {
    const listado = await request(app).get('/api/tickets').set('Authorization', admin);
    const ticket = listado.body.tickets[0];
    const laura = db
      .prepare("SELECT id FROM usuarios WHERE correo = 'laura@empresa.com'")
      .get() as { id: number };

    const respuesta = await request(app)
      .post(`/api/tickets/${numeroPublico(ticket.identificador_ticket)}/asignar`)
      .set('Authorization', admin)
      .send({ usuarioId: laura.id });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.ticket.usuario_nombre).toBe('Laura');
  });

  it('permite al administrador reasignar un ticket y dejarlo sin responsable', async () => {
    const ticket = db.prepare('SELECT id, identificador_ticket FROM tickets LIMIT 1').get() as {
      id: number;
      identificador_ticket: string;
    };
    const laura = db
      .prepare("SELECT id FROM usuarios WHERE correo = 'laura@empresa.com'")
      .get() as { id: number };
    const carlos = db
      .prepare("SELECT id FROM usuarios WHERE correo = 'carlos@empresa.com'")
      .get() as { id: number };
    db.prepare('UPDATE tickets SET usuario_id = ? WHERE id = ?').run(laura.id, ticket.id);

    const reasignar = await request(app)
      .post(`/api/tickets/${numeroPublico(ticket.identificador_ticket)}/asignar`)
      .set('Authorization', admin)
      .send({ usuarioId: carlos.id });
    const desasignar = await request(app)
      .post(`/api/tickets/${numeroPublico(ticket.identificador_ticket)}/asignar`)
      .set('Authorization', admin)
      .send({ usuarioId: null });

    expect(reasignar.status).toBe(200);
    expect(reasignar.body.ticket.usuario_id).toBe(carlos.id);
    expect(reasignar.body.ticket.usuario_nombre).toBe('Carlos');
    expect(desasignar.status).toBe(200);
    expect(desasignar.body.ticket.usuario_id).toBeNull();
    expect(desasignar.body.ticket.usuario_nombre).toBeNull();
  });

  it('permite a un gestor asignarse un ticket sin responsable', async () => {
    const ticket = db.prepare('SELECT id, identificador_ticket FROM tickets LIMIT 1').get() as {
      id: number;
      identificador_ticket: string;
    };
    db.prepare('UPDATE tickets SET usuario_id = NULL WHERE id = ?').run(ticket.id);
    const laura = db
      .prepare("SELECT id FROM usuarios WHERE correo = 'laura@empresa.com'")
      .get() as { id: number };

    const respuesta = await request(app)
      .post(`/api/tickets/${numeroPublico(ticket.identificador_ticket)}/asignar`)
      .set('Authorization', gestor)
      .send({ usuarioId: laura.id });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.ticket.usuario_id).toBe(laura.id);
    expect(respuesta.body.ticket.usuario_nombre).toBe('Laura');
  });

  it('impide que un gestor asigne un ticket a otra persona o lo desasigne', async () => {
    const ticket = db.prepare('SELECT id, identificador_ticket FROM tickets LIMIT 1').get() as {
      id: number;
      identificador_ticket: string;
    };
    db.prepare('UPDATE tickets SET usuario_id = NULL WHERE id = ?').run(ticket.id);
    const carlos = db
      .prepare("SELECT id FROM usuarios WHERE correo = 'carlos@empresa.com'")
      .get() as { id: number };

    const aOtraPersona = await request(app)
      .post(`/api/tickets/${numeroPublico(ticket.identificador_ticket)}/asignar`)
      .set('Authorization', gestor)
      .send({ usuarioId: carlos.id });
    const desasignar = await request(app)
      .post(`/api/tickets/${numeroPublico(ticket.identificador_ticket)}/asignar`)
      .set('Authorization', gestor)
      .send({ usuarioId: null });

    expect(aOtraPersona.status).toBe(403);
    expect(aOtraPersona.body.error).toBe('SIN_PERMISOS');
    expect(desasignar.status).toBe(403);
    expect(desasignar.body.error).toBe('SIN_PERMISOS');
    const sigueLibre = db.prepare('SELECT usuario_id FROM tickets WHERE id = ?').get(ticket.id) as {
      usuario_id: number | null;
    };
    expect(sigueLibre.usuario_id).toBeNull();
  });

  it('impide que un gestor se apropie de un ticket ya asignado', async () => {
    const ticket = db.prepare('SELECT id, identificador_ticket FROM tickets LIMIT 1').get() as {
      id: number;
      identificador_ticket: string;
    };
    const laura = db
      .prepare("SELECT id FROM usuarios WHERE correo = 'laura@empresa.com'")
      .get() as { id: number };
    const carlos = db
      .prepare("SELECT id FROM usuarios WHERE correo = 'carlos@empresa.com'")
      .get() as { id: number };
    db.prepare('UPDATE tickets SET usuario_id = ? WHERE id = ?').run(carlos.id, ticket.id);

    const respuesta = await request(app)
      .post(`/api/tickets/${numeroPublico(ticket.identificador_ticket)}/asignar`)
      .set('Authorization', gestor)
      .send({ usuarioId: laura.id });

    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error).toBe('SIN_PERMISOS');
  });

  it('restringe la bandeja de errores al administrador', async () => {
    const comoAdmin = await request(app).get('/api/mensajes-erroneos').set('Authorization', admin);
    const comoGestor = await request(app).get('/api/mensajes-erroneos').set('Authorization', gestor);

    expect(comoAdmin.status).toBe(200);
    expect(comoAdmin.body.mensajes).toHaveLength(2);
    expect(comoGestor.status).toBe(403);
  });

  it('permite al administrador revisar un mensaje erróneo', async () => {
    const listado = await request(app).get('/api/mensajes-erroneos').set('Authorization', admin);
    const id = listado.body.mensajes[0].id;

    const respuesta = await request(app)
      .post(`/api/mensajes-erroneos/${id}/revisar`)
      .set('Authorization', admin);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.mensaje.revisado).toBe(1);
  });

  it('gestiona los usuarios sólo para el administrador', async () => {
    const comoAdmin = await request(app).get('/api/usuarios').set('Authorization', admin);
    const comoGestor = await request(app).get('/api/usuarios').set('Authorization', gestor);

    expect(comoAdmin.status).toBe(200);
    expect(comoAdmin.body.usuarios.length).toBe(5);
    expect(comoGestor.status).toBe(403);
  });

  it('crea un usuario con la contraseña cifrada', async () => {
    const respuesta = await request(app)
      .post('/api/usuarios')
      .set('Authorization', admin)
      .send({
        nombre: 'Nuevo Gestor',
        correo: 'nuevo@empresa.com',
        rol: 'GESTOR',
        password: 'clave1234',
      });

    expect(respuesta.status).toBe(201);
    expect(respuesta.body.usuario.correo).toBe('nuevo@empresa.com');

    const fila = db
      .prepare('SELECT password FROM usuarios WHERE correo = ?')
      .get('nuevo@empresa.com') as { password: string };
    expect(fila.password).not.toBe('clave1234');
    expect(fila.password.startsWith('$2')).toBe(true);
  });

  it('numera solicitudes e incidencias con una sola serie', () => {
    expect(
      identificadoresEnOrden([
        'SOLICITUD',
        'SOLICITUD',
        'INCIDENCIA',
        'SOLICITUD',
        'INCIDENCIA',
      ]),
    ).toEqual(['REQ-0001', 'REQ-0002', 'INC-0003', 'REQ-0004', 'INC-0005']);
  });

  it('reserva el siguiente número sin reiniciar el contador al cambiar de tipo', () => {
    const solicitud = reservarSiguienteIdentificador(db, 'SOLICITUD');
    const numero = Number(solicitud.split('-')[1]);
    const origen = db
      .prepare("SELECT proyecto_id, estado_id, fecha_creacion FROM tickets LIMIT 1")
      .get() as { proyecto_id: number; estado_id: number; fecha_creacion: string };

    db.prepare(
      `INSERT INTO tickets
         (identificador_ticket, proyecto_id, estado_id, tipo, asunto, fecha_creacion, fecha_actualizacion)
       VALUES (?, ?, ?, 'SOLICITUD', 'Reserva', ?, ?)`,
    ).run(solicitud, origen.proyecto_id, origen.estado_id, origen.fecha_creacion, origen.fecha_creacion);

    const incidencia = reservarSiguienteIdentificador(db, 'INCIDENCIA');
    expect(solicitud.startsWith('REQ-')).toBe(true);
    expect(incidencia).toBe(`INC-${String(numero + 1).padStart(4, '0')}`);
  });

  it('impide guardar una solicitud con el número de una incidencia ya existente', () => {
    const origen = db
      .prepare("SELECT proyecto_id, estado_id, fecha_creacion FROM tickets WHERE identificador_ticket = 'INC-1047'")
      .get() as { proyecto_id: number; estado_id: number; fecha_creacion: string };

    expect(() => {
      db.prepare(
        `INSERT INTO tickets
           (identificador_ticket, proyecto_id, estado_id, tipo, asunto, fecha_creacion, fecha_actualizacion)
         VALUES ('REQ-1047', ?, ?, 'SOLICITUD', 'Duplicado', ?, ?)`,
      ).run(origen.proyecto_id, origen.estado_id, origen.fecha_creacion, origen.fecha_creacion);
    }).toThrow();
  });
});
