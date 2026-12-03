import { Pipe, PipeTransform } from '@angular/core';

/**
 * Formatea una marca temporal `YYYY-MM-DD HH:mm` con el formato corto usado
 * en el historial de mensajes del prototipo: «18/10/2026 12:30».
 */
@Pipe({ name: 'fechaCorta', standalone: true })
export class FechaCortaPipe implements PipeTransform {
  transform(valor: string | null | undefined): string {
    if (!valor) return '—';
    const coincidencia = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(valor);
    if (!coincidencia) return valor;
    return `${coincidencia[3]}/${coincidencia[2]}/${coincidencia[1]} ${coincidencia[4]}:${coincidencia[5]}`;
  }
}
