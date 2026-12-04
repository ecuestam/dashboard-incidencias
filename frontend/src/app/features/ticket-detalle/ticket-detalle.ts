import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import type { Estado, Mensaje, Ticket, Usuario } from '../../core/models/modelos';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { TemaService } from '../../core/services/tema.service';
import { SelectorComponent, type OpcionSelector } from '../../shared/components/selector/selector';
import { numeroDeTicket } from '../../core/utils/numero-ticket';
import { FechaCortaPipe } from '../../shared/pipes/fecha-corta.pipe';
import { TiempoRelativoPipe } from '../../shared/pipes/tiempo-relativo.pipe';

/**
 * Vista detallada de un ticket (RF6 · H-26 … H-30).
 *
 * Reproduce las Figuras 11, 12 y 13 del plan de trabajo: cabecera con los
 * metadatos estructurados, insignia de estado, historial de mensajes en
 * orden cronológico con avatar e iniciales, botones «Copiar ID» y
 * «Asignar a mí» (si el ticket no tiene responsable) y campo para
 * añadir una actualización al historial. El administrador ve siempre
 * el desplegable de «Asignado a», también si el ticket ya tiene
 * responsable, y puede dejarlo sin asignar.
 */
@Component({
  selector: 'app-ticket-detalle',
  standalone: true,
  imports: [FormsModule, SelectorComponent, FechaCortaPipe, TiempoRelativoPipe],
  templateUrl: './ticket-detalle.html',
  styleUrl: './ticket-detalle.scss',
})
export class TicketDetalleComponent {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  readonly tema = inject(TemaService);

  readonly ticket = signal<Ticket | null>(null);
  readonly mensajes = signal<Mensaje[]>([]);
  readonly usuarios = signal<Usuario[]>([]);
  readonly estados = signal<Estado[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly copiado = signal(false);
  readonly asignando = signal(false);
  readonly enviando = signal(false);
  readonly resumenPendiente = signal(false);

  nuevoMensaje = '';

  readonly esAdmin = computed(() => this.auth.esAdministrador());

  /**
   * Catálogo del administrador. «Sin asignar» va el primero para poder
   * quitar el responsable de un ticket que ya estaba asignado.
   */
  readonly opcionesUsuarios = computed<OpcionSelector[]>(() => [
    { valor: null, etiqueta: 'Sin asignar' },
    ...this.usuarios().map((usuario) => ({
      valor: usuario.id,
      etiqueta: `${usuario.nombre} (${usuario.rol === 'ADMINISTRADOR' ? 'Administrador' : 'Gestor'})`,
    })),
  ]);

  constructor() {
    // La ruta es `/tickets/<número>` (1047), no la clave interna del ticket.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const numero = Number(params.get('numero'));
      if (!Number.isInteger(numero) || numero <= 0) {
        this.error.set('No se ha podido cargar el ticket solicitado.');
        this.cargando.set(false);
        return;
      }
      this.cargar(numero);
    });

    this.api.listarUsuarios().subscribe({
      next: (respuesta) => this.usuarios.set(respuesta.usuarios),
      error: () => undefined,
    });
    this.api.listarEstados().subscribe({
      next: (respuesta) => this.estados.set(respuesta.estados),
      error: () => undefined,
    });
  }

  cargar(id: number): void {
    this.cargando.set(true);
    this.api.detalleTicket(id).subscribe({
      next: (detalle) => {
        this.ticket.set(detalle.ticket);
        this.mensajes.set(detalle.mensajes);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No se ha podido cargar el ticket solicitado.');
        this.cargando.set(false);
      },
    });
  }

  /** Copia el identificador del ticket al portapapeles (H-30). */
  async copiarId(): Promise<void> {
    const ticket = this.ticket();
    if (!ticket) return;

    try {
      await navigator.clipboard.writeText(ticket.identificador_ticket);
    } catch {
      // Navegadores sin permiso de portapapeles: se usa un campo temporal.
      const auxiliar = document.createElement('textarea');
      auxiliar.value = ticket.identificador_ticket;
      auxiliar.setAttribute('readonly', '');
      auxiliar.style.position = 'absolute';
      auxiliar.style.left = '-9999px';
      document.body.appendChild(auxiliar);
      auxiliar.select();
      document.execCommand('copy');
      document.body.removeChild(auxiliar);
    }

    this.copiado.set(true);
    setTimeout(() => this.copiado.set(false), 2200);
  }

  /** Asigna el ticket a un usuario (administrador) o al usuario activo. */
  asignar(valor: string | number | null): void {
    const ticket = this.ticket();
    if (!ticket || this.asignando()) return;

    const usuarioId = valor === null ? null : Number(valor);
    const numero = this.numeroPublico(ticket);
    this.asignando.set(true);
    this.api.asignarTicket(numero, usuarioId).subscribe({
      next: () => {
        this.asignando.set(false);
        this.cargar(numero);
      },
      error: () => {
        this.asignando.set(false);
        this.error.set('No se ha podido asignar el ticket.');
      },
    });
  }

  /** Asigna el ticket al usuario que está usando la aplicación. */
  asignarAMi(): void {
    const usuario = this.auth.usuario();
    if (!usuario) return;
    this.asignar(usuario.id);
  }

  /** Añade una actualización al historial del ticket. */
  enviar(): void {
    const ticket = this.ticket();
    const cuerpo = this.nuevoMensaje.trim();
    if (!ticket || !cuerpo) return;

    this.enviando.set(true);
    const numero = this.numeroPublico(ticket);
    this.api.anadirMensaje(numero, cuerpo).subscribe({
      next: () => {
        this.nuevoMensaje = '';
        this.enviando.set(false);
        this.cargar(numero);
      },
      error: () => {
        this.enviando.set(false);
        this.error.set('No se ha podido añadir el mensaje al historial.');
      },
    });
  }

  /** Regenera los resúmenes de IA del ticket. */
  resumirConIa(): void {
    const ticket = this.ticket();
    if (!ticket) return;

    this.resumenPendiente.set(true);
    const numero = this.numeroPublico(ticket);
    this.api.resumirTicket(numero).subscribe({
      next: () => {
        this.resumenPendiente.set(false);
        this.cargar(numero);
      },
      error: () => {
        this.resumenPendiente.set(false);
        this.error.set('El módulo de IA no está disponible en este momento.');
      },
    });
  }

  /** Número de la URL. Coincide con la parte numérica del identificador. */
  private numeroPublico(ticket: Ticket): number {
    return numeroDeTicket(ticket.identificador_ticket) ?? Number(this.route.snapshot.paramMap.get('numero'));
  }

  /** Vuelve al cuadro de mando conservando los filtros (H-29). */
  volver(): void {
    void this.router.navigate(['/']);
  }

  claseEstado(): string {
    const grupo = this.ticket()?.estado_grupo;
    if (grupo === 'ABIERTO') return 'punto-estado--abierta';
    if (grupo === 'EN_PROCESO') return 'punto-estado--en-proceso';
    return 'punto-estado--cerrada';
  }

  claseInsignia(): string {
    const grupo = this.ticket()?.estado_grupo;
    if (grupo === 'ABIERTO') return 'insignia--abierta';
    if (grupo === 'EN_PROCESO') return 'insignia--en-proceso';
    return 'insignia--cerrada';
  }

  /** Tipo de ticket legible (H-28). */
  tipoLegible(): string {
    const tipo = this.ticket()?.tipo;
    return tipo === 'SOLICITUD' ? 'Solicitud (REQ)' : 'Incidencia (INC)';
  }

  /** Iniciales del remitente para el avatar. */
  iniciales(correo: string): string {
    const local = correo.split('@')[0] ?? '';
    const partes = local.split(/[._-]+/).filter(Boolean);
    if (partes.length === 0) return '?';
    if (partes.length === 1) return partes[0]!.slice(0, 2).toUpperCase();
    return (partes[0]![0]! + partes[1]![0]!).toUpperCase();
  }
}
