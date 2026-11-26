import type { TipoTicket } from './types.js';

/**
 * El número de un ticket es único en todo el sistema, sin serie distinta
 * para solicitudes e incidencias. La URL pública usa solo ese número
 * (`/tickets/1047`), así que REQ-1047 e INC-1047 no pueden coexistir.
 *
 * Cuando el sistema asigna el número (y no lo trae ya la plataforma de
 * origen), el contador es el máximo existente + 1 y el identificador se
 * rellena al menos a cuatro dígitos: REQ-0001, REQ-0002, INC-0003…
 */

/** Ancho mínimo del número dentro del identificador (`7` → `0007`). */
export const ANCHO_NUMERO_TICKET = 4;

/** Parte numérica de un identificador: `INC-1047` y `REQ-0003` → `1047` y `3`. */
export function numeroDesdeIdentificador(identificador: string): number | null {
  const coincidencia = /(\d+)\s*$/.exec(identificador.trim());
  if (!coincidencia) return null;

  const numero = Number(coincidencia[1]);
  if (!Number.isSafeInteger(numero) || numero <= 0) return null;
  return numero;
}

/** `7` → `0007`. Los números de más de cuatro dígitos se conservan. */
export function formatearNumeroTicket(numero: number): string {
  return String(numero).padStart(ANCHO_NUMERO_TICKET, '0');
}

/** Identificador canónico a partir del tipo y del número compartido. */
export function formatearIdentificador(tipo: TipoTicket, numero: number): string {
  const prefijo = tipo === 'SOLICITUD' ? 'REQ' : 'INC';
  return `${prefijo}-${formatearNumeroTicket(numero)}`;
}

/**
 * Siguiente número de la serie única.
 * No distingue el prefijo: el máximo entre REQ e INC manda.
 */
export function siguienteNumeroGlobal(numeros: readonly number[]): number {
  let maximo = 0;
  for (const numero of numeros) {
    if (Number.isInteger(numero) && numero > maximo) maximo = numero;
  }
  return maximo + 1;
}

/**
 * Aplica la serie compartida a una secuencia de altas.
 * Sirve para fijar la regla de negocio con independencia de la base de datos.
 */
export function identificadoresEnOrden(tipos: readonly TipoTicket[]): string[] {
  const ocupados: number[] = [];
  return tipos.map((tipo) => {
    const numero = siguienteNumeroGlobal(ocupados);
    ocupados.push(numero);
    return formatearIdentificador(tipo, numero);
  });
}
