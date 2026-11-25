/**
 * Esquema relacional de la base de datos (SQLite).
 *
 * Réplica fiel del modelo relacional descrito en el apartado 3.3 del plan
 * de trabajo (Figura 3: proyectos, estados, usuarios, tickets, mensajes,
 * mensajes_erroneos), con las siguientes decisiones de implementación:
 *
 *  - `estados.grupo` permite agrupar los estados en los tres bloques que
 *    muestran los contadores del cuadro de mando (H-13) sin codificar la
 *    agregación en la aplicación:
 *      ABIERTO   → Abierto
 *      EN_PROCESO → En proceso, Pendiente
 *      CERRADO   → Resuelto, Cerrado
 *    La codificación por color (verde / amarillo / rojo) es la de H-12.
 *  - `tickets` usa la clave compuesta (proyecto_id, identificador_ticket)
 *    porque el identificador de ticket es único *dentro* de cada proyecto.
 *  - El número (la parte tras el guion) es además único en todo el sistema,
 *    sin serie aparte para REQ e INC: la URL pública es `/tickets/<número>`.
 *  - `mensajes.resumen_ia` / `puntos_clave_ia` almacenan la salida del
 *    módulo de IA para no recalcularla en cada lectura.
 */
export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS proyectos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre          VARCHAR(50)  NOT NULL UNIQUE,
  descripcion     TEXT,
  fecha_creacion  DATETIME     NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS estados (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre        VARCHAR(20) NOT NULL UNIQUE,
  codigo_color  VARCHAR(7)  NOT NULL,
  grupo         VARCHAR(20) NOT NULL CHECK (grupo IN ('ABIERTO', 'EN_PROCESO', 'CERRADO'))
);

CREATE TABLE IF NOT EXISTS usuarios (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre          VARCHAR(50)  NOT NULL,
  correo          VARCHAR(100) NOT NULL UNIQUE,
  rol             VARCHAR(20)  NOT NULL CHECK (rol IN ('ADMINISTRADOR', 'GESTOR')),
  password        VARCHAR(255) NOT NULL,
  activo          INTEGER      NOT NULL DEFAULT 1,
  fecha_creacion  DATETIME     NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tickets (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  identificador_ticket  VARCHAR(20) NOT NULL,
  proyecto_id           INTEGER      NOT NULL REFERENCES proyectos(id),
  estado_id             INTEGER      NOT NULL REFERENCES estados(id),
  usuario_id            INTEGER      REFERENCES usuarios(id),
  tipo                  VARCHAR(10)  NOT NULL CHECK (tipo IN ('INCIDENCIA', 'SOLICITUD')),
  asunto                VARCHAR(255) NOT NULL,
  fecha_creacion        DATETIME     NOT NULL,
  fecha_actualizacion   DATETIME     NOT NULL,
  UNIQUE (proyecto_id, identificador_ticket)
);

CREATE TABLE IF NOT EXISTS mensajes (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id         INTEGER      NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  remitente_email   VARCHAR(150) NOT NULL,
  remitente_nombre  VARCHAR(100),
  asunto            VARCHAR(255) NOT NULL,
  cuerpo            TEXT         NOT NULL,
  fecha_recepcion   DATETIME     NOT NULL,
  es_nuevo          INTEGER      NOT NULL DEFAULT 1,
  resumen_ia        TEXT,
  puntos_clave_ia   TEXT
);

CREATE TABLE IF NOT EXISTS mensajes_erroneos (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  remitente_email  VARCHAR(150),
  asunto           VARCHAR(255),
  cuerpo_crudo     TEXT         NOT NULL,
  motivo_error     TEXT         NOT NULL,
  fecha_recepcion  DATETIME     NOT NULL,
  revisado         INTEGER      NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_tickets_proyecto        ON tickets (proyecto_id);
CREATE INDEX IF NOT EXISTS idx_tickets_estado          ON tickets (estado_id);
CREATE INDEX IF NOT EXISTS idx_tickets_usuario         ON tickets (usuario_id);
CREATE INDEX IF NOT EXISTS idx_tickets_actualizacion   ON tickets (fecha_actualizacion DESC);
CREATE INDEX IF NOT EXISTS idx_tickets_identificador   ON tickets (identificador_ticket);
-- El número no distingue el prefijo: REQ-1047 e INC-1047 ocuparían la misma URL.
CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_numero
  ON tickets (
    CAST(substr(identificador_ticket, instr(identificador_ticket, '-') + 1) AS INTEGER)
  );
CREATE INDEX IF NOT EXISTS idx_mensajes_ticket         ON mensajes (ticket_id, fecha_recepcion);
CREATE INDEX IF NOT EXISTS idx_mensajes_erroneos_rev   ON mensajes_erroneos (revisado);
`;

/** Estados iniciales con su color y su grupo de agregación (H-12, H-13). */
export const ESTADOS_INICIALES: ReadonlyArray<{
  nombre: string;
  codigo_color: string;
  grupo: 'ABIERTO' | 'EN_PROCESO' | 'CERRADO';
}> = [
  { nombre: 'Abierto', codigo_color: '#22c55e', grupo: 'ABIERTO' },
  { nombre: 'En proceso', codigo_color: '#f59e0b', grupo: 'EN_PROCESO' },
  { nombre: 'Pendiente', codigo_color: '#f59e0b', grupo: 'EN_PROCESO' },
  { nombre: 'Resuelto', codigo_color: '#ef4444', grupo: 'CERRADO' },
  { nombre: 'Cerrado', codigo_color: '#ef4444', grupo: 'CERRADO' },
];
