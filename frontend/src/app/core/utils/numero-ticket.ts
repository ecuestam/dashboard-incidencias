/**
 * Número público del ticket, el mismo que aparece en la URL de detalle.
 * `INC-1047` y `REQ-0003` se abren en `/tickets/1047` y `/tickets/3`.
 * El prefijo no forma parte de la ruta: la numeración es única para
 * solicitudes e incidencias.
 */

/** Parte numérica de un identificador: `INC-1047` y `REQ-0003` → `1047` y `3`. */
export function numeroDeTicket(identificador: string): number | null {
  const coincidencia = /-(\d+)\s*$/.exec(identificador.trim());
  if (!coincidencia) return null;

  const numero = Number(coincidencia[1]);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
}
