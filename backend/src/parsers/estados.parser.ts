import type { EstadoNombre } from '../domain/types.js';
import { contarTerminos } from '../utils/texto.js';

/**
 * Motor de clasificación de estados (H-08).
 *
 * Interpreta el estado actual de la incidencia a partir de palabras clave
 * del contenido del correo. Se aplica un recuento de coincidencias por
 * estado sobre el texto normalizado (sin acentos ni mayúsculas) y gana el
 * estado con mayor número de coincidencias. En caso de empate se aplica el
 * orden de prioridad definido abajo, que va del estado más avanzado al
 * menos avanzado.
 *
 * Los términos se evaluan por límite de palabra, de forma que "cierre" no
 * coincide dentro de "adversario" y "cerrado" sí coincide en "ticket cerrado".
 */

export interface ReglaEstado {
  nombre: EstadoNombre;
  grupo: 'ABIERTO' | 'EN_PROCESO' | 'CERRADO';
  terminos: readonly string[];
}

/** Orden de prioridad para desempatar (más avanzado primero). */
export const PRIORIDAD_ESTADOS: readonly EstadoNombre[] = [
  'Cerrado',
  'Resuelto',
  'En proceso',
  'Pendiente',
  'Abierto',
];

export const REGLAS_ESTADO: readonly ReglaEstado[] = [
  {
    nombre: 'Cerrado',
    grupo: 'CERRADO',
    terminos: [
      'cerrado',
      'cerrada',
      'cierre',
      'cierre definitivo',
      'se cierra',
      'cerramos',
      'cerrar la incidencia',
      'incidencia cerrada',
      'ticket cerrado',
      'finalizado',
      'finalizada',
    ],
  },
  {
    nombre: 'Resuelto',
    grupo: 'CERRADO',
    terminos: [
      'resuelto',
      'resuelta',
      'resolucion',
      'solucionado',
      'solucionada',
      'solucion',
      'corregido',
      'corregida',
      'corregidos',
      'arreglado',
      'arreglada',
      'aplicado el fix',
      'fix aplicado',
      'resuelto y cerrado',
    ],
  },
  {
    nombre: 'En proceso',
    grupo: 'EN_PROCESO',
    terminos: [
      'en proceso',
      'en curso',
      'procesando',
      'procesamos',
      'trabajando en',
      'estamos trabajando',
      'investigando',
      'investigacion',
      'en analisis',
      'en curso de',
    ],
  },
  {
    nombre: 'Pendiente',
    grupo: 'EN_PROCESO',
    terminos: [
      'pendiente',
      'pendientes',
      'esperando',
      'en espera',
      'requiere informacion',
      'falta informacion',
      'a la espera',
      'awaiting',
      'necesitamos que',
      'nos hace falta',
    ],
  },
  {
    nombre: 'Abierto',
    grupo: 'ABIERTO',
    terminos: [
      'abierto',
      'abierta',
      'nueva incidencia',
      'nuevo ticket',
      'nuevo reporte',
      'se ha creado',
      'creado el ticket',
    ],
  },
];

/**
 * Clasifica el estado de una incidencia a partir del texto del correo.
 * Si no hay ninguna coincidencia se devuelve `Abierto`, que es el estado
 * por defecto de un ticket recién creado.
 */
export function clasificarEstado(texto: string): EstadoNombre {
  let mejor: { nombre: EstadoNombre; puntos: number } | null = null;

  for (const regla of REGLAS_ESTADO) {
    const puntos = contarTerminos(texto, regla.terminos);
    if (puntos === 0) continue;
    if (!mejor || puntos > mejor.puntos) {
      mejor = { nombre: regla.nombre, puntos };
      continue;
    }
    if (puntos === mejor.puntos) {
      const prioridadActual = PRIORIDAD_ESTADOS.indexOf(regla.nombre);
      const prioridadMejor = PRIORIDAD_ESTADOS.indexOf(mejor.nombre);
      if (prioridadActual >= 0 && prioridadActual < prioridadMejor) {
        mejor = { nombre: regla.nombre, puntos };
      }
    }
  }

  return mejor?.nombre ?? 'Abierto';
}

/** Devuelve el grupo de agregación (H-13) de un estado concreto. */
export function grupoDeEstado(nombre: string): 'ABIERTO' | 'EN_PROCESO' | 'CERRADO' {
  const regla = REGLAS_ESTADO.find((item) => item.nombre === nombre);
  return regla?.grupo ?? 'ABIERTO';
}
