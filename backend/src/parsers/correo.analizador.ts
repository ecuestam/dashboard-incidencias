import type { AnalisisCorreo, CorreoEntrada, EstadoNombre, TipoTicket } from '../domain/types.js';
import { normalizarFecha } from '../utils/fecha.js';
import { htmlATexto } from '../utils/texto.js';
import { clasificarEstado } from './estados.parser.js';
import { resolverProyecto } from './proyecto.resolver.js';
import {
  extraerIdentificador,
  normalizarIdentificador,
  tipoDesdeIdentificador,
} from './ticket.parser.js';

/**
 * Analizador de correos entrantes (RF2 / H-05 a H-08).
 *
 * Recibe el correo tal y como lo entrega el proveedor de correo y devuelve
 * los campos estructurados: identificador de ticket, tipo, proyecto, asunto,
 * fecha y estado. Si no es posible extraer el identificador o asignar el
 * proyecto, el análisis informa del `motivo_error` y el correo se aislará
 * en la bandeja de mensajes erróneos (H-03, H-09).
 */

export interface OpcionesAnalisis {
  /** Nombres de los proyectos registrados en la base de datos. */
  proyectos: readonly string[];
}

export const MOTIVO_SIN_IDENTIFICADOR =
  'No se ha podido extraer el identificador de ticket del asunto ni del cuerpo.';
export const MOTIVO_SIN_PROYECTO =
  'No se ha podido asignar el correo a ningún proyecto registrado.';
export const MOTIVO_SIN_FECHA =
  'El correo no incluye una fecha de recepción utilizable.';

/**
 * Limpia el asunto para usarlo como título del ticket.
 *
 * Las plataformas de ticketing suelen responder con `Re: [INC-1042] Error…`.
 * El título del ticket debe ser estable y legible, por lo que se retiran
 * los prefijos de respuesta y la etiqueta con el identificador (que ya se
 * muestra por separado en la interfaz).
 */
export function limpiarAsunto(asunto: string, identificador?: string | null): string {
  let limpio = asunto.trim();

  // Prefijos de respuesta: «Re:», «RE:», «Fwd:», «Fw:», «RV:».
  limpio = limpio.replace(/^\s*(re|rv|fwd|fw)\s*(\[\d+\])?\s*:\s*/i, '');

  // Etiqueta inicial con el identificador del ticket: «[INC-1042]».
  if (identificador) {
    const etiqueta = new RegExp(`^\\s*\\[[^\\]]{0,20}\\]\\s*`);
    limpio = limpio.replace(etiqueta, '');
  }

  limpio = limpio.trim();
  return limpio.length > 0 ? limpio : asunto.trim();
}

export function analizarCorreo(
  correo: CorreoEntrada,
  opciones: OpcionesAnalisis,
): AnalisisCorreo {
  const asunto = (correo.asunto ?? '').trim();
  const cuerpoBruto = correo.cuerpo ?? '';
  const cuerpo = cuerpoBruto.includes('<') ? htmlATexto(cuerpoBruto) : cuerpoBruto.trim();

  // --- Identificador de ticket (H-05) -----------------------------------
  let identificador: string | null = null;
  let tipo: TipoTicket | null = null;

  if (correo.identificador_ticket) {
    identificador = normalizarIdentificador(correo.identificador_ticket);
    tipo = tipoDesdeIdentificador(identificador);
  } else {
    const extraido = extraerIdentificador(asunto, cuerpo);
    if (extraido) {
      identificador = extraido.identificador;
      tipo = extraido.tipo;
    }
  }

  // --- Proyecto de origen (H-06) ----------------------------------------
  const { proyecto } = resolverProyecto(
    {
      proyectos: opciones.proyectos,
      etiquetas: correo.etiquetas,
      proyectoDeclarado: correo.proyecto,
      remitente_email: correo.remitente_email,
    },
    asunto,
    cuerpo,
  );

  // --- Fecha de recepción (H-07) ----------------------------------------
  const fecha =
    normalizarFecha(correo.fecha ?? null) ?? normalizarFecha(new Date()) ?? '';

  // --- Estado de la incidencia (H-08) -----------------------------------
  const estado: EstadoNombre = clasificarEstado(`${asunto}\n${cuerpo}`);

  // --- Motivo de error ---------------------------------------------------
  let motivo_error: string | null = null;
  if (!identificador) {
    motivo_error = MOTIVO_SIN_IDENTIFICADOR;
  } else if (!proyecto) {
    motivo_error = MOTIVO_SIN_PROYECTO;
  }

  return {
    identificador_ticket: identificador,
    tipo,
    proyecto,
    asunto: asunto || identificador || '(Sin asunto)',
    asunto_ticket: limpiarAsunto(asunto, identificador),
    fecha,
    estado,
    motivo_error,
  };
}

/** Extrae el nombre legible del remitente a partir del correo. */
export function nombreRemitente(
  correo: CorreoEntrada,
): string | null {
  if (correo.remitente_nombre?.trim()) return correo.remitente_nombre.trim();
  const local = correo.remitente_email.split('@')[0] ?? '';
  if (!local) return null;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1))
    .join(' ');
}
