/**
 * Generación de CSV (H-35).
 *
 * Se exporta el listado de tickets **tal y como se ve en pantalla**, es
 * decir, respetando los filtros multicriterio aplicados en el cuadro de
 * mando.
 */

function escapar(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  const texto =
    typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean'
      ? String(valor)
      : JSON.stringify(valor);
  if (/[",;\n\r]/.test(texto)) {
    return `"${texto.replaceAll('"', '""')}"`;
  }
  return texto;
}

export function aCSV(
  cabeceras: readonly string[],
  filas: ReadonlyArray<readonly unknown[]>,
  separador = ','): string {
  const lineas: string[] = [];
  lineas.push(cabeceras.map(escapar).join(separador));
  for (const fila of filas) {
    lineas.push(fila.map(escapar).join(separador));
  }
  // BOM UTF-8 para que Excel reconozca los acentos.
  return `\uFEFF${lineas.join('\r\n')}\r\n`;
}
