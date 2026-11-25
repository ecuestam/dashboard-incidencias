/**
 * Utilidades de texto: normalización para comparar sin acentos ni mayúsculas.
 * Se usan tanto en el parser de estados como en el resolutor de proyectos.
 */

/** Elimina diacríticos, pasa a minúsculas y colapsa espacios. */
export function normalizar(texto: string | null | undefined): string {
  if (!texto) return '';
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Escapa los metacaráacteres de una expresión regular. */
export function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Cuenta cuántas veces aparece cualquiera de los términos en el texto.
 * La búsqueda es por límite de palabra y no distingue acentos ni mayúsculas.
 */
export function contarTerminos(texto: string, terminos: readonly string[]): number {
  const base = normalizar(texto);
  if (!base) return 0;

  let total = 0;
  for (const termino of terminos) {
    const patron = new RegExp(
      `(^|[^a-z0-9])${escaparRegex(normalizar(termino))}([^a-z0-9]|$)`,
      'g',
    );
    const coincidencias = base.match(patron);
    total += coincidencias ? coincidencias.length : 0;
  }
  return total;
}

/** Elimina el HTML de un correo y devuelve el texto plano legible. */
export function htmlATexto(html: string): string {
  if (!html) return '';
  const sinEstilos = html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const entidades: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&aacute;': 'á',
    '&eacute;': 'é',
    '&iacute;': 'í',
    '&oacute;': 'ó',
    '&uacute;': 'ú',
    '&ntilde;': 'ñ',
  };
  let texto = sinEstilos;
  for (const [entidad, caracter] of Object.entries(entidades)) {
    texto = texto.replaceAll(entidad, caracter);
  }
  return texto
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((linea) => linea.trim())
    .join('\n')
    .trim();
}

/** Capitaliza la primera letra de un texto. */
export function capitalizar(texto: string): string {
  if (!texto) return texto;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
