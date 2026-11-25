import { normalizar } from '../utils/texto.js';

/**
 * Resolución del proyecto de origen de un correo (H-06).
 *
 * El plan de trabajo indica que «el correo contiene etiquetas o metadatos
 * del proyecto en su cabecera». La resolución implementa una cadena de
 * prioridad explícita y auditable:
 *
 *   1. Campo `proyecto` explícito del payload.
 *   2. Etiquetas (`etiquetas[]`) que coincidan con un proyecto registrado.
 *   3. Etiqueta de proyecto en el asunto: `[Proyecto Alfa]` o `(Proyecto Alfa)`.
 *   4. Mención del nombre de un proyecto registrado en el cuerpo del correo.
 *   5. Dominio del remitente, mediante el mapa de dominios configurado.
 *
 * Si ninguna fuente permite asignar el correo a un proyecto, el correo se
 * considera un mensaje erróneo (H-03) y queda en la bandeja de revisión.
 */

/** Mapa dominio de remitente → proyecto. Configurable por aplicación. */
export const DOMINIOS_POR_PROYECTO: ReadonlyArray<{
  dominio: string;
  proyecto: string;
}> = [
  { dominio: 'proyecto-alfa.com', proyecto: 'Proyecto Alfa' },
  { dominio: 'proyecto-beta.com', proyecto: 'Proyecto Beta' },
  { dominio: 'proyecto-gamma.com', proyecto: 'Proyecto Gamma' },
  { dominio: 'proyecto-delta.com', proyecto: 'Proyecto Delta' },
  { dominio: 'proyecto-epsilon.com', proyecto: 'Proyecto Epsilon' },
];

export interface ContextoResolucion {
  /** Nombres de los proyectos registrados en la base de datos. */
  proyectos: readonly string[];
  /** Etiquetas de cabecera que acompañan al correo. */
  etiquetas?: readonly string[] | null;
  /** Proyecto declarado explícitamente en el payload. */
  proyectoDeclarado?: string | null;
  /** Dominio del remitente. */
  remitente_email?: string | null;
}

export interface ResultadoResolucion {
  proyecto: string | null;
  /** Descripción de la regla aplicada, útil para trazar el proceso. */
  origen: string | null;
}

function coincideProyecto(nombre: string, proyectos: readonly string[]): string | null {
  const objetivo = normalizar(nombre);
  if (!objetivo) return null;
  for (const proyecto of proyectos) {
    if (normalizar(proyecto) === objetivo) return proyecto;
  }
  return null;
}

function contieneProyecto(texto: string, proyectos: readonly string[]): string | null {
  const base = normalizar(texto);
  if (!base) return null;
  for (const proyecto of proyectos) {
    const nombre = normalizar(proyecto);
    if (!nombre) continue;
    if (new RegExp(`(^|[^a-z0-9])${escapar(nombre)}([^a-z0-9]|$)`).test(base)) {
      return proyecto;
    }
  }
  return null;
}

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dominioDe(correo: string | null | undefined): string | null {
  if (!correo) return null;
  const arroba = correo.lastIndexOf('@');
  if (arroba < 0) return null;
  return correo.slice(arroba + 1).toLowerCase();
}

export function resolverProyecto(
  contexto: ContextoResolucion,
  asunto: string,
  cuerpo: string,
): ResultadoResolucion {
  const { proyectos } = contexto;
  if (proyectos.length === 0) {
    return { proyecto: null, origen: null };
  }

  // 1. Proyecto declarado explícitamente.
  if (contexto.proyectoDeclarado) {
    const exacto = coincideProyecto(contexto.proyectoDeclarado, proyectos);
    if (exacto) return { proyecto: exacto, origen: 'campo proyecto' };
    const porCuerpo = contieneProyecto(contexto.proyectoDeclarado, proyectos);
    if (porCuerpo) return { proyecto: porCuerpo, origen: 'campo proyecto' };
  }

  // 2. Etiquetas de cabecera.
  for (const etiqueta of contexto.etiquetas ?? []) {
    const coincide = coincideProyecto(etiqueta, proyectos);
    if (coincide) return { proyecto: coincide, origen: 'etiqueta de cabecera' };
  }

  // 3. Etiqueta de proyecto dentro del asunto: `[Proyecto Alfa]`.
  const etiquetaAsunto = /[[(]([^[\]()]{2,60})[\])]/.exec(asunto);
  if (etiquetaAsunto) {
    const coincide = coincideProyecto(etiquetaAsunto[1], proyectos);
    if (coincide) return { proyecto: coincide, origen: 'etiqueta del asunto' };
  }

  // 4. Mención en el cuerpo del correo.
  const porCuerpo = contieneProyecto(cuerpo, proyectos);
  if (porCuerpo) return { proyecto: porCuerpo, origen: 'mención en el cuerpo' };

  // 5. Dominio del remitente.
  const dominio = dominioDe(contexto.remitente_email);
  if (dominio) {
    for (const mapeo of DOMINIOS_POR_PROYECTO) {
      if (dominio === mapeo.dominio || dominio.endsWith(`.${mapeo.dominio}`)) {
        const coincide = coincideProyecto(mapeo.proyecto, proyectos);
        if (coincide) return { proyecto: coincide, origen: 'dominio del remitente' };
      }
    }
  }

  return { proyecto: null, origen: null };
}
