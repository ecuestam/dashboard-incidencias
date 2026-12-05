import { Component, ElementRef, HostListener, input, output, signal } from '@angular/core';

export interface OpcionSelector {
  /** Valor que se emite al seleccionar. `null` representa «Todos». */
  valor: string | number | null;
  /** Texto visible de la opción. */
  etiqueta: string;
  /** Color del punto de estado (opcional). */
  color?: string | null;
  /** Texto auxiliar de la opción (opcional). */
  descripcion?: string | null;
}

/**
 * Selector desplegable (Figuras 9 y 10 del plan de trabajo).
 *
 * Sustituye al `<select>` nativo para reproducir el aspecto del prototipo:
 * disparador con etiqueta y valor, menú con puntos de color por estado y
 * elemento activo resaltado. Se implementa con ARIA (`listbox` / `option`)
 * para mantener la accesibilidad exigida en el apartado 1.3.3 del plan.
 */
@Component({
  selector: 'app-selector',
  standalone: true,
  templateUrl: './selector.html',
  styleUrl: './selector.scss',
})
export class SelectorComponent {
  /** Prefijo de la etiqueta, p. ej. «Proyecto». */
  readonly etiqueta = input.required<string>();
  /** Opciones disponibles. */
  readonly opciones = input.required<OpcionSelector[]>();
  /** Valor seleccionado actualmente. */
  readonly valor = input<string | number | null>(null);
  /** Etiqueta mostrada cuando no hay ninguna opción seleccionada. */
  readonly vacio = input<string>('Todos');
  /** Indica si hay un criterio activo (resalta el disparador). */
  readonly activo = input(false);

  readonly seleccion = output<string | number | null>();

  readonly abierto = signal(false);

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  /** Valor visible en el disparador. */
  valorActual(): string {
    const actual = this.opciones().find((opcion) => opcion.valor === this.valor());
    return actual ? actual.etiqueta : this.vacio();
  }

  alternar(): void {
    this.abierto.update((estado) => !estado);
  }

  cerrar(): void {
    this.abierto.set(false);
  }

  elegir(opcion: OpcionSelector): void {
    this.seleccion.emit(opcion.valor);
    this.cerrar();
  }

  /** Cierra el menú si el usuario pulsa fuera del componente. */
  @HostListener('document:click', ['$event'])
  onClickFuera(event: Event): void {
    if (!this.abierto()) return;
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.cerrar();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cerrar();
  }
}
