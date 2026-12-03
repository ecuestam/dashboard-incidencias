import { Pipe, PipeTransform } from '@angular/core';

/**
 * Pipe que traduce una marca temporal `YYYY-MM-DD HH:mm` a una expresión
 * relativa en castellano («Hace 10 min», «Hace 2 horas», «Ayer»).
 *
 * Se usa en las tarjetas de ticket del cuadro de mando, igual que en los
 * prototipos («Última actualización: Hace 10 min»).
 */
@Pipe({ name: 'tiempoRelativo', standalone: true })
export class TiempoRelativoPipe implements PipeTransform {
  transform(valor: string | null | undefined, ahora: Date = new Date()): string {
    if (!valor) return '—';

    const fecha = this.parsear(valor);
    if (!fecha) return '—';

    const diferenciaMs = ahora.getTime() - fecha.getTime();
    const minutos = Math.round(diferenciaMs / 60_000);

    if (minutos < 1) return 'Ahora mismo';
    if (minutos < 60) return `Hace ${minutos} min`;

    const horas = Math.round(minutos / 60);
    if (horas < 24) return `Hace ${horas} ${horas === 1 ? 'hora' : 'horas'}`;

    const dias = Math.round(horas / 24);
    if (dias === 1) return 'Ayer';
    if (dias < 30) return `Hace ${dias} días`;

    const meses = Math.round(dias / 30);
    if (meses < 12) return `Hace ${meses} ${meses === 1 ? 'mes' : 'meses'}`;

    const anios = Math.round(meses / 12);
    return `Hace ${anios} ${anios === 1 ? 'año' : 'años'}`;
  }

  /**
   * Interpreta la marca temporal almacenada por el backend. El backend
   * devuelve `YYYY-MM-DD HH:mm` en la zona horaria configurada, por lo que
   * se reconstruye la fecha local equivalente.
   */
  private parsear(valor: string): Date | null {
    const coincidencia = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(valor);
    if (!coincidencia) {
      const fecha = new Date(valor);
      return Number.isNaN(fecha.getTime()) ? null : fecha;
    }
    return new Date(
      Number(coincidencia[1]),
      Number(coincidencia[2]) - 1,
      Number(coincidencia[3]),
      Number(coincidencia[4]),
      Number(coincidencia[5]),
    );
  }
}
