/**
 * Utilidades de descarga en el navegador (H-35).
 *
 * El CSV se obtiene con HttpClient para que el interceptor añada el token.
 * Después se dispara la descarga desde un blob local: un enlace directo a
 * `/api/tickets/export.csv` no envía `Authorization` y el servidor responde
 * 401 en JSON, que el navegador intenta guardar como `export.json`.
 */

/** Nombre de respaldo si el servidor no envía Content-Disposition. */
export const NOMBRE_CSV_POR_DEFECTO = 'tickets.csv';

/**
 * Extrae el nombre de fichero de `Content-Disposition`.
 * Admite `filename="..."` y `filename*=UTF-8''...`.
 */
export function nombreDesdeCabecera(
  cabecera: string | null | undefined,
  porDefecto = NOMBRE_CSV_POR_DEFECTO,
): string {
  if (!cabecera) return porDefecto;

  const utf = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(cabecera);
  if (utf?.[1]) {
    try {
      return decodeURIComponent(utf[1].trim());
    } catch {
      return utf[1].trim();
    }
  }

  const simple = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/i.exec(cabecera);
  const nombre = (simple?.[1] ?? simple?.[2] ?? '').trim();
  return nombre || porDefecto;
}

/**
 * Dispara la descarga de un blob.
 *
 * El blob no se revoca al instante: si el navegador pide ruta de guardado,
 * revocarlo antes de que termine deja el origen vacío y Chrome muestra
 * «El archivo no estaba disponible en el sitio».
 */
export function descargarBlob(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
