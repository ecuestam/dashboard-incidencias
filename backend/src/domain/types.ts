/**
 * Tipos de dominio del sistema.
 *
 * Reflejan el diagrama de clases (Figura 2 del plan) y el modelo relacional
 * (Figura 3). Las entidades se modelan como tipos planos separados de las
 * filas de SQLite; el mapeo ocurre en la capa de servicios.
 */

export type Rol = 'ADMINISTRADOR' | 'GESTOR';

export type GrupoEstado = 'ABIERTO' | 'EN_PROCESO' | 'CERRADO';

export type TipoTicket = 'INCIDENCIA' | 'SOLICITUD';

export type EstadoNombre =
  | 'Abierto'
  | 'En proceso'
  | 'Pendiente'
  | 'Resuelto'
  | 'Cerrado';

export interface Proyecto {
  id: number;
  nombre: string;
  descripcion: string | null;
  fecha_creacion: string;
}

export interface Estado {
  id: number;
  /** `EstadoNombre | (string & {})` mantiene el autocompletado sin restringir la BD. */
  nombre: EstadoNombre | (string & {});
  codigo_color: string;
  grupo: GrupoEstado;
}

export interface Usuario {
  id: number;
  nombre: string;
  correo: string;
  rol: Rol;
  password: string;
  activo: number;
  fecha_creacion: string;
}

export interface UsuarioPublico {
  id: number;
  nombre: string;
  correo: string;
  rol: Rol;
  activo: number;
  fecha_creacion: string;
}

export interface Ticket {
  id: number;
  identificador_ticket: string;
  proyecto_id: number;
  estado_id: number;
  usuario_id: number | null;
  tipo: TipoTicket;
  asunto: string;
  fecha_creacion: string;
  fecha_actualizacion: string;
}

export interface Mensaje {
  id: number;
  ticket_id: number;
  remitente_email: string;
  remitente_nombre: string | null;
  asunto: string;
  cuerpo: string;
  fecha_recepcion: string;
  es_nuevo: number;
  resumen_ia: string | null;
  puntos_clave_ia: string | null;
}

export interface MensajeErroneo {
  id: number;
  remitente_email: string | null;
  asunto: string | null;
  cuerpo_crudo: string;
  motivo_error: string;
  fecha_recepcion: string;
  revisado: number;
}

/** Ticket enriquecido con los datos que el cuadro de mando necesita. */
export interface TicketDetallado extends Ticket {
  proyecto_nombre: string;
  estado_nombre: string;
  estado_color: string;
  estado_grupo: GrupoEstado;
  usuario_nombre: string | null;
  usuario_correo: string | null;
  /** Correo del remitente del primer mensaje del ticket. */
  remitente_email: string | null;
  total_mensajes: number;
  mensajes_nuevos: number;
  tiene_ia: number;
}

/** Mensaje con los metadatos del ticket al que pertenece. */
export interface MensajeDetallado extends Omit<Mensaje, 'puntos_clave_ia'> {
  /** Puntos clave del resumen de IA ya deserializados. */
  puntos_clave_ia: string[] | null;
}

export interface Estadisticas {
  total: number;
  por_grupo: Record<GrupoEstado, number>;
  por_estado: Array<{ nombre: string; color: string; total: number }>;
  mensajes_erroneos: number;
  mensajes_erroneos_sin_revisar: number;
  tickets_sin_asignar: number;
  tickets_con_ia: number;
}

/** Estructura de un correo tal y como lo entrega el proveedor de correo. */
export interface CorreoEntrada {
  remitente_email: string;
  remitente_nombre?: string | null;
  asunto: string;
  cuerpo: string;
  fecha?: string | Date | null;
  proyecto?: string | null;
  etiquetas?: string[] | null;
  /** Correo del agente al que la plataforma asigna el ticket. */
  asignado_email?: string | null;
  identificador_ticket?: string | null;
  message_id?: string | null;
}

/** Resultado del análisis de un correo: extracción + clasificación. */
export interface AnalisisCorreo {
  identificador_ticket: string | null;
  tipo: TipoTicket | null;
  proyecto: string | null;
  /** Asunto original del mensaje (se conserva en el historial). */
  asunto: string;
  /** Asunto limpio, usado como título estable del ticket. */
  asunto_ticket: string;
  fecha: string;
  estado: EstadoNombre | null;
  motivo_error: string | null;
}
