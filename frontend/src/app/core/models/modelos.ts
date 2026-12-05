/** Modelos de dominio compartidos con la API REST del backend. */

export type Rol = 'ADMINISTRADOR' | 'GESTOR';

export type GrupoEstado = 'ABIERTO' | 'EN_PROCESO' | 'CERRADO';

/**
 * Categorías del filtro de estado del cuadro de mando.
 * Un ticket sigue pudiendo estar en En proceso, Pendiente, Resuelto o Cerrado;
 * el filtro los agrupa para no obligar a elegir cada variante por separado.
 */
export const CATEGORIAS_FILTRO_ESTADO: ReadonlyArray<{
  valor: GrupoEstado;
  etiqueta: string;
  color: string;
}> = [
  { valor: 'ABIERTO', etiqueta: 'Abierto', color: '#22c55e' },
  { valor: 'EN_PROCESO', etiqueta: 'En proceso/Pendiente', color: '#f59e0b' },
  { valor: 'CERRADO', etiqueta: 'Resuelto/Cerrado', color: '#ef4444' },
];

/** Etiqueta visible de una categoría de filtro, o el código si no está catalogada. */
export function etiquetaCategoriaEstado(grupo: GrupoEstado): string {
  return CATEGORIAS_FILTRO_ESTADO.find((categoria) => categoria.valor === grupo)?.etiqueta ?? grupo;
}

export type TipoTicket = 'INCIDENCIA' | 'SOLICITUD';

export interface Usuario {
  id: number;
  nombre: string;
  correo: string;
  rol: Rol;
  activo: number;
  fecha_creacion: string;
}

export interface Sesion {
  token: string;
  usuario: Usuario;
}

export interface Estado {
  id: number;
  nombre: string;
  codigo_color: string;
  grupo: GrupoEstado;
}

export interface Proyecto {
  id: number;
  nombre: string;
  descripcion: string | null;
  fecha_creacion: string;
  total_tickets?: number;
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
  proyecto_nombre: string;
  estado_nombre: string;
  estado_color: string;
  estado_grupo: GrupoEstado;
  usuario_nombre: string | null;
  usuario_correo: string | null;
  remitente_email: string | null;
  total_mensajes: number;
  mensajes_nuevos: number;
  tiene_ia: number;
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
  puntos_clave_ia: string[] | null;
}

export interface DetalleTicket {
  ticket: Ticket;
  mensajes: Mensaje[];
}

export interface ListadoTickets {
  tickets: Ticket[];
  total: number;
  pagina: number;
  tamano: number;
  totalPaginas: number;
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

export interface MensajeErroneo {
  id: number;
  remitente_email: string | null;
  asunto: string | null;
  cuerpo_crudo: string;
  motivo_error: string;
  fecha_recepcion: string;
  revisado: number;
}

/** Criterios de filtrado multicriterio del cuadro de mando (H-19 … H-23). */
export interface Filtros {
  proyectoId: number | null;
  estadoId: number | null;
  /** Categoría del filtro de estado: Abierto, En proceso/Pendiente o Resuelto/Cerrado. */
  grupo: GrupoEstado | null;
  asignadoId: number | null;
  sinAsignar: boolean;
  desde: string | null;
  hasta: string | null;
  texto: string;
  pagina: number;
  tamano: number;
  orden: 'fecha_actualizacion' | 'fecha_creacion' | 'identificador_ticket';
  direccion: 'asc' | 'desc';
}

export const FILTROS_VACIOS: Filtros = {
  proyectoId: null,
  estadoId: null,
  grupo: null,
  asignadoId: null,
  sinAsignar: false,
  desde: null,
  hasta: null,
  texto: '',
  pagina: 1,
  tamano: 50,
  orden: 'fecha_actualizacion',
  direccion: 'desc',
};
