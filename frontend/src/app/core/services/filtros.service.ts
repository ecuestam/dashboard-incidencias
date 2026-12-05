import { Injectable, computed, signal } from '@angular/core';
import type { Filtros } from '../models/modelos';
import { FILTROS_VACIOS } from '../models/modelos';

/**
 * Estado de los filtros multicriterio del cuadro de mando.
 *
 * Vive en un servicio y no en el componente para que los criterios se
 * conserven cuando el usuario abre el detalle de un ticket y vuelve atrás
 * (H-29: «la interfaz regresa al dashboard manteniendo los filtros
 * anteriores intactos»).
 */
@Injectable({ providedIn: 'root' })
export class FiltrosService {
  private readonly _filtros = signal<Filtros>({ ...FILTROS_VACIOS });
  private readonly _textoBusqueda = signal('');

  readonly filtros = this._filtros.asReadonly();
  readonly textoBusqueda = this._textoBusqueda.asReadonly();

  /** Número de criterios activos, para mostrar el aviso de la interfaz. */
  readonly activos = computed(() => {
    const filtros = this._filtros();
    let total = 0;
    if (filtros.proyectoId !== null) total += 1;
    if (filtros.grupo !== null || filtros.estadoId !== null) total += 1;
    if (filtros.sinAsignar || filtros.asignadoId !== null) total += 1;
    if (filtros.desde || filtros.hasta) total += 1;
    if (filtros.texto.trim()) total += 1;
    return total;
  });

  actualizar(parcial: Partial<Filtros>): void {
    this._filtros.update((actual) => ({ ...actual, ...parcial, pagina: 1 }));
  }

  actualizarTexto(texto: string): void {
    this._textoBusqueda.set(texto);
    this.actualizar({ texto });
  }

  irPagina(pagina: number): void {
    this._filtros.update((actual) => ({ ...actual, pagina }));
  }

  limpiar(): void {
    this._textoBusqueda.set('');
    this._filtros.set({ ...FILTROS_VACIOS });
  }
}
