import { getConfig } from '../config/env.js';

/**
 * Manejo de marcas temporales.
 *
 * H-07 exige almacenar la fecha y hora de cada correo en formato
 * `YYYY-MM-DD HH:mm`. Se almacena en la zona horaria configurada (TZ) y en
 * ese mismo formato textual, de modo que los filtros por rango de fechas
 * (H-21) se resuelven con comparaciones lexicográficas en SQL, que en este
 * formato son equivalentes a las cronológicas.
 */

const FORMATO_SQL = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/;
const FORMATO_ISO_SIN_ZONA = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/;
const FORMATO_ISO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const FORMATO_EUROPEO = /^(\d{1,2})[/](\d{1,2})[/](\d{4})(?:[T ](\d{1,2}):(\d{2}))?/;

function partes(date: Date, timeZone: string): Record<string, string> {
  const formateador = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const resultado: Record<string, string> = {};
  for (const parte of formateador.formatToParts(date)) {
    if (parte.type !== 'literal') resultado[parte.type] = parte.value;
  }
  return resultado;
}

/** Devuelve la fecha en formato `YYYY-MM-DD HH:mm` para la zona indicada. */
export function formatearFecha(date: Date, timeZone = getConfig().timezone): string {
  const p = partes(date, timeZone);
  return `${p['year']}-${p['month']}-${p['day']} ${p['hour']}:${p['minute']}`;
}

/** Devuelve la fecha en formato `YYYY-MM-DD` para la zona indicada. */
export function formatearDia(date: Date, timeZone = getConfig().timezone): string {
  const p = partes(date, timeZone);
  return `${p['year']}-${p['month']}-${p['day']}`;
}

/** Marca temporal actual en el formato de almacenamiento. */
export function ahora(timeZone = getConfig().timezone): string {
  return formatearFecha(new Date(), timeZone);
}

/**
 * Convierte la entrada heterogénea de una fecha a `Date`.
 * Acepta Date, ISO-8601 (con o sin zona), `YYYY-MM-DD HH:mm`, `DD/MM/YYYY`
 * y cabeceras RFC 2822 propias del correo electrónico.
 */
export function parsearFecha(valor: string | Date | null | undefined): Date | null {
  if (!valor) return null;
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;

  const texto = valor.trim();
  if (!texto) return null;

  if (FORMATO_SQL.test(texto)) {
    return new Date(texto.replace(' ', 'T'));
  }
  if (FORMATO_ISO_SIN_ZONA.test(texto)) {
    return new Date(texto.replace(' ', 'T'));
  }
  if (FORMATO_ISO_FECHA.test(texto)) {
    return new Date(`${texto}T00:00:00`);
  }
  const europeo = FORMATO_EUROPEO.exec(texto);
  if (europeo) {
    const [, dia, mes, anio, hora = '00', minuto = '00'] = europeo;
    return new Date(
      Number(anio),
      Number(mes) - 1,
      Number(dia),
      Number(hora),
      Number(minuto),
      0,
      0,
    );
  }

  const fecha = new Date(texto);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/**
 * Normaliza cualquier entrada de fecha al formato de almacenamiento.
 * Devuelve `null` si el valor no es interpretable como fecha.
 */
export function normalizarFecha(
  valor: string | Date | null | undefined,
  timeZone = getConfig().timezone,
): string | null {
  const fecha = parsearFecha(valor);
  if (!fecha) return null;
  return formatearFecha(fecha, timeZone);
}

/**
 * Calcula el instante (epoch ms) correspondiente a un texto `YYYY-MM-DD HH:mm`
 * almacenado en la zona horaria configurada. Permite comparar y ordenar
 * marcas temporales almacenadas como texto plano.
 */
export function instanteDesdeTexto(texto: string, timeZone = getConfig().timezone): number {
  const naive = new Date(texto.replace(' ', 'T'));
  if (Number.isNaN(naive.getTime())) return 0;

  // Desplazamiento de la zona en ese instante:
  const p = partes(naive, timeZone);
  const comoSiFueraUtc = Date.UTC(
    Number(p['year']),
    Number(p['month']) - 1,
    Number(p['day']),
    Number(p['hour']),
    Number(p['minute']),
    0,
    0,
  );
  const desplazamiento = comoSiFueraUtc - Math.floor(naive.getTime() / 60_000) * 60_000;
  return naive.getTime() - desplazamiento;
}

/** Devuelve `true` si `instante` está dentro del rango [desde, hasta]. */
export function dentroDeRango(
  instante: number,
  desde: string | null | undefined,
  hasta: string | null | undefined,
  timeZone = getConfig().timezone,
): boolean {
  if (desde) {
    const limite = instanteDesdeTexto(`${desde.slice(0, 10)} 00:00`, timeZone);
    if (instante < limite) return false;
  }
  if (hasta) {
    const limite = instanteDesdeTexto(`${hasta.slice(0, 10)} 23:59`, timeZone);
    if (instante > limite) return false;
  }
  return true;
}
