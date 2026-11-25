import { formatearNumeroTicket } from '../domain/numero-ticket.js';
import type { TipoTicket } from '../domain/types.js';
import { normalizar } from '../utils/texto.js';

/**
 * Extracción del identificador de ticket (H-05) y del tipo de ticket.
 *
 * Formatos soportados, por orden de prioridad:
 *   1. `INC-1042`, `REQ-1041`  → prefijos de 3 letras + guion + dígitos
 *   2. `#1042`, `ticket 1042`, `tkt 1042`  → número suelto con prefijo "ticket"
 *   3. `INCIDENCIA-1042` / `SOLICITUD-1041` → prefijo textual largo
 */

const PREFIJOS_TICKET: Record<string, TipoTicket> = {
  INC: 'INCIDENCIA',
  REQ: 'SOLICITUD',
};

const RE_PATRON_CORTO = /\b([A-Z]{2,4})[-_ ]?(\d{2,10})\b/gi;
const RE_PATRON_LARGO =
  /\b(INCIDENCIA|SOLICITUD|INCIDENCIAS|SOLICITUDES)[-_ ]?(\d{2,10})\b/gi;
const RE_PATRON_NUMERO = /\b(?:ticket|tkt|incidencia|solicitud)\s*[#:]?\s*(\d{2,10})\b/gi;

export interface IdentificadorExtraido {
  identificador: string;
  tipo: TipoTicket;
}

/**
 * Extrae el identificador del ticket del texto (asunto y/o cuerpo).
 * Devuelve `null` si no se encuentra ninguno.
 */
export function extraerIdentificador(
  ...textos: Array<string | null | undefined>
): IdentificadorExtraido | null {
  const fuente = textos.filter(Boolean).join(' \n ');

  const largo = RE_PATRON_LARGO.exec(fuente);
  RE_PATRON_LARGO.lastIndex = 0;
  if (largo) {
    const prefijo = largo[1].toUpperCase();
    const numero = largo[2];
    const esIncidencia = prefijo.startsWith('INC');
    return {
      identificador: `${esIncidencia ? 'INC' : 'REQ'}-${formatearNumeroTicket(Number(numero))}`,
      tipo: esIncidencia ? 'INCIDENCIA' : 'SOLICITUD',
    };
  }

  let corto: RegExpExecArray | null;
  while ((corto = RE_PATRON_CORTO.exec(fuente)) !== null) {
    const prefijo = corto[1].toUpperCase();
    const numero = corto[2];
    const tipo = PREFIJOS_TICKET[prefijo];
    if (tipo) {
      RE_PATRON_CORTO.lastIndex = 0;
      return { identificador: `${prefijo}-${formatearNumeroTicket(Number(numero))}`, tipo };
    }
  }
  RE_PATRON_CORTO.lastIndex = 0;

  const numerico = RE_PATRON_NUMERO.exec(fuente);
  RE_PATRON_NUMERO.lastIndex = 0;
  if (numerico) {
    return {
      identificador: `INC-${formatearNumeroTicket(Number(numerico[1]))}`,
      tipo: 'INCIDENCIA',
    };
  }

  return null;
}

/** Deduce el tipo de ticket a partir de un identificador ya conocido. */
export function tipoDesdeIdentificador(identificador: string): TipoTicket {
  const prefijo = identificador.split('-')[0]?.toUpperCase() ?? '';
  return PREFIJOS_TICKET[prefijo] ?? 'INCIDENCIA';
}

/** Normaliza un identificador: `inc-1042` → `INC-1042`. */
export function normalizarIdentificador(identificador: string): string {
  const limpio = identificador.trim().toUpperCase().replace(/\s+/g, '');
  const coincidencia = /^([A-Z]{2,4})[-_]?(\d{1,10})$/.exec(limpio);
  if (coincidencia) {
    const prefijo = coincidencia[1];
    if (prefijo === 'INC' || prefijo === 'REQ') {
      return `${prefijo}-${formatearNumeroTicket(Number(coincidencia[2]))}`;
    }
  }
  return '';
}

/** Compara dos identificadores ignorando mayúsculas y guiones. */
export function identificadoresEquivalentes(a: string, b: string): boolean {
  return normalizar(a).replace(/-/g, '') === normalizar(b).replace(/-/g, '');
}

/** Extrae el número de ticket de un texto ya normalizado (para búsquedas). */
export function esNumeroDeTicket(texto: string): boolean {
  return normalizar(texto).length > 0;
}
