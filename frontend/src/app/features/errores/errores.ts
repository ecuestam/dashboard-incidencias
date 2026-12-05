import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { MensajeErroneo } from '../../core/models/modelos';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { FechaCortaPipe } from '../../shared/pipes/fecha-corta.pipe';

/**
 * Bandeja de mensajes erróneos (H-03, H-09).
 *
 * Muestra los correos que el sistema no ha podido clasificar, el motivo
 * del fallo y permite reintentar su procesado una vez corregida la causa.
 */
@Component({
  selector: 'app-errores',
  standalone: true,
  imports: [FechaCortaPipe],
  templateUrl: './errores.html',
  styleUrl: './errores.scss',
})
export class ErroresComponent {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);

  readonly mensajes = signal<MensajeErroneo[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly soloPendientes = signal(false);

  constructor() {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.api.listarMensajesErroneos(this.soloPendientes()).subscribe({
      next: (respuesta) => {
        this.mensajes.set(respuesta.mensajes);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No se ha podido cargar la bandeja de mensajes erróneos.');
        this.cargando.set(false);
      },
    });
  }

  /** Vuelve al cuadro de mando. Los filtros siguen en FiltrosService, igual que en el detalle. */
  volver(): void {
    void this.router.navigate(['/']);
  }

  alternarPendientes(): void {
    this.soloPendientes.update((valor) => !valor);
    this.cargar();
  }

  revisar(mensaje: MensajeErroneo): void {
    this.api.revisarMensajeErroneo(mensaje.id).subscribe({
      next: () => {
        this.aviso.set('Mensaje marcado como revisado.');
        this.cargar();
      },
      error: () => this.error.set('No se ha podido marcar el mensaje como revisado.'),
    });
  }

  reintentar(mensaje: MensajeErroneo): void {
    this.api.reintentarMensajeErroneo(mensaje.id).subscribe({
      next: () => {
        this.aviso.set('Se ha intentado procesar de nuevo el mensaje.');
        this.cargar();
      },
      error: () => this.error.set('No se ha podido reintentar el procesado.'),
    });
  }

  eliminar(mensaje: MensajeErroneo): void {
    if (!confirm('¿Descartar definitivamente este mensaje erróneo?')) return;

    this.api.eliminarMensajeErroneo(mensaje.id).subscribe({
      next: () => {
        this.aviso.set('Mensaje descartado.');
        this.cargar();
      },
      error: () => this.error.set('No se ha podido descartar el mensaje.'),
    });
  }
}
