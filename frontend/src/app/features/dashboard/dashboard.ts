import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CATEGORIAS_FILTRO_ESTADO,
  etiquetaCategoriaEstado,
  type Estadisticas,
  type Estado,
  type Filtros,
  type GrupoEstado,
  type Proyecto,
  type Ticket,
  type Usuario,
} from '../../core/models/modelos';
import { ApiService } from '../../core/services/api.service';
import { FiltrosService } from '../../core/services/filtros.service';
import { AuthService } from '../../core/services/auth.service';
import { TemaService } from '../../core/services/tema.service';
import { SelectorComponent, type OpcionSelector } from '../../shared/components/selector/selector';
import { numeroDeTicket } from '../../core/utils/numero-ticket';
import { descargarBlob, nombreDesdeCabecera } from '../../core/utils/descarga';
import { TiempoRelativoPipe } from '../../shared/pipes/tiempo-relativo.pipe';

const GRUPOS_FILTRO: ReadonlySet<string> = new Set(['ABIERTO', 'EN_PROCESO', 'CERRADO']);

function esGrupoFiltro(valor: string | number | null): valor is GrupoEstado {
  return typeof valor === 'string' && GRUPOS_FILTRO.has(valor);
}

/**
 * Cuadro de mando (RF3, RF4, RF5 · H-11 … H-25, H-35).
 *
 * Reproduce las Figuras 7 y 8 del plan de trabajo: cabecera con el rol del
 * usuario, tarjetas de métricas, barra de filtros multicriterio, agrupación
 * de tickets por proyecto con punto de color por estado y distintivo de
 * «Nuevo mensaje».
 */
@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [FormsModule, RouterLink, SelectorComponent, TiempoRelativoPipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class DashboardComponent {
  private readonly api = inject(ApiService);
  /** Número que forma la URL `/tickets/<número>`. */
  readonly numeroDeTicket = numeroDeTicket;
  readonly auth = inject(AuthService);
  readonly tema = inject(TemaService);
  readonly estadoFiltros = inject(FiltrosService);

  readonly filtros = this.estadoFiltros.filtros;
  readonly tickets = signal<Ticket[]>([]);
  readonly proyectos = signal<Proyecto[]>([]);
  readonly estados = signal<Estado[]>([]);
  readonly usuarios = signal<Usuario[]>([]);
  readonly estadisticas = signal<Estadisticas | null>(null);
  readonly cargando = signal(true);
  readonly errorCarga = signal<string | null>(null);
  readonly totalPaginas = signal(1);
  readonly pagina = signal(1);
  readonly mostrarAyuda = signal(false);
  readonly copiado = signal<string | null>(null);

  /** Texto de búsqueda con enlace diferido (búsqueda en vivo, H-22). */
  readonly textoBusqueda = this.estadoFiltros.textoBusqueda;

  constructor() {
    this.cargarCatalogos();
    this.cargar();

    // Al cambiar cualquier criterio se recarga el listado (H-23).
    effect(() => {
      const filtros = this.filtros();
      this.cargar();
      void filtros;
    });
  }

  readonly esAdmin = computed(() => this.auth.esAdministrador());

  /** Etiqueta del rol mostrada junto al título (Figuras 7 y 8). */
  readonly etiquetaRol = computed(() => {
    const usuario = this.auth.usuario();
    if (!usuario) return '';
    return usuario.rol === 'ADMINISTRADOR' ? 'Administrador' : `${usuario.nombre} (Gestor)`;
  });

  /** Opciones del filtro de proyecto (H-19). */
  readonly opcionesProyecto = computed<OpcionSelector[]>(() => [
    { valor: null, etiqueta: 'Todos' },
    ...this.proyectos().map((proyecto) => ({
      valor: proyecto.id,
      etiqueta: proyecto.nombre,
      descripcion: proyecto.total_tickets ? `${proyecto.total_tickets} tickets` : null,
    })),
  ]);

  /**
   * Opciones del filtro de estado (H-20).
   * Tres categorías: Abierto, En proceso/Pendiente y Resuelto/Cerrado.
   */
  readonly opcionesEstado = computed<OpcionSelector[]>(() => [
    { valor: null, etiqueta: 'Todos' },
    ...CATEGORIAS_FILTRO_ESTADO.map((categoria) => ({
      valor: categoria.valor,
      etiqueta: categoria.etiqueta,
      color: categoria.color,
    })),
  ]);

  /** Opciones del filtro de asignación (Figura 10). */
  readonly opcionesAsignado = computed<OpcionSelector[]>(() => [
    { valor: null, etiqueta: 'Todos' },
    { valor: 'sin_asignar', etiqueta: 'Sin asignar' },
    ...this.usuarios().map((usuario) => ({
      valor: usuario.id,
      etiqueta: `${usuario.nombre} (${usuario.rol === 'ADMINISTRADOR' ? 'Administrador' : 'Gestor'})`,
    })),
  ]);

  /** Tickets agrupados por proyecto, ordenados alfabéticamente por proyecto. */
  readonly grupos = computed(() => {
    const mapa = new Map<string, Ticket[]>();
    for (const ticket of this.tickets()) {
      const lista = mapa.get(ticket.proyecto_nombre) ?? [];
      lista.push(ticket);
      mapa.set(ticket.proyecto_nombre, lista);
    }
    return Array.from(mapa.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'es'))
      .map(([nombre, tickets]) => ({ nombre, tickets }));
  });

  /** Descripción de los criterios activos (H-25). */
  readonly filtrosActivos = computed(() => {
    const filtros = this.filtros();
    const chips: Array<{ clave: string; etiqueta: string; limpiar: () => void }> = [];

    if (filtros.proyectoId !== null) {
      const proyecto = this.proyectos().find((p) => p.id === filtros.proyectoId);
      chips.push({
        clave: 'proyecto',
        etiqueta: `Proyecto: ${proyecto?.nombre ?? '—'}`,
        limpiar: () => this.actualizarFiltro({ proyectoId: null }),
      });
    }
    if (filtros.grupo !== null) {
      chips.push({
        clave: 'estado',
        etiqueta: `Estado: ${etiquetaCategoriaEstado(filtros.grupo)}`,
        limpiar: () => this.actualizarFiltro({ grupo: null, estadoId: null }),
      });
    } else if (filtros.estadoId !== null) {
      const estado = this.estados().find((e) => e.id === filtros.estadoId);
      chips.push({
        clave: 'estado',
        etiqueta: `Estado: ${estado?.nombre ?? '—'}`,
        limpiar: () => this.actualizarFiltro({ estadoId: null }),
      });
    }
    if (filtros.sinAsignar) {
      chips.push({
        clave: 'asignado',
        etiqueta: 'Asignado: Sin asignar',
        limpiar: () => this.actualizarFiltro({ sinAsignar: false, asignadoId: null }),
      });
    } else if (filtros.asignadoId !== null) {
      const usuario = this.usuarios().find((u) => u.id === filtros.asignadoId);
      chips.push({
        clave: 'asignado',
        etiqueta: `Asignado: ${usuario?.nombre ?? '—'}`,
        limpiar: () => this.actualizarFiltro({ asignadoId: null }),
      });
    }
    if (filtros.desde || filtros.hasta) {
      chips.push({
        clave: 'fechas',
        etiqueta: `Fechas: ${filtros.desde ?? '…'} → ${filtros.hasta ?? '…'}`,
        limpiar: () => this.actualizarFiltro({ desde: null, hasta: null }),
      });
    }
    if (filtros.texto.trim()) {
      chips.push({
        clave: 'texto',
        etiqueta: `Búsqueda: ${filtros.texto.trim()}`,
        limpiar: () => this.estadoFiltros.actualizarTexto(''),
      });
    }
    return chips;
  });

  // --- Carga de datos ----------------------------------------------------

  private cargarCatalogos(): void {
    this.api.listarProyectos().subscribe({
      next: (respuesta) => this.proyectos.set(respuesta.proyectos),
      error: () => this.errorCarga.set('No se han podido cargar los proyectos.'),
    });
    this.api.listarEstados().subscribe({
      next: (respuesta) => this.estados.set(respuesta.estados),
      error: () => this.errorCarga.set('No se han podido cargar los estados.'),
    });
    this.api.listarUsuarios().subscribe({
      next: (respuesta) => this.usuarios.set(respuesta.usuarios),
      error: () => undefined,
    });
  }

  cargar(): void {
    this.cargando.set(true);
    this.errorCarga.set(null);

    this.api.listarTickets(this.filtros()).subscribe({
      next: (respuesta) => {
        this.tickets.set(respuesta.tickets);
        this.totalPaginas.set(respuesta.totalPaginas);
        this.pagina.set(respuesta.pagina);
        this.cargando.set(false);
      },
      error: () => {
        this.errorCarga.set('No se ha podido cargar el cuadro de mando.');
        this.cargando.set(false);
      },
    });

    this.api.estadisticas().subscribe({
      next: (estadisticas) => this.estadisticas.set(estadisticas),
      error: () => undefined,
    });
  }

  /** Refresco manual del cuadro de mando (H-18). */
  actualizar(): void {
    this.cargar();
  }

  // --- Filtros ------------------------------------------------------------

  actualizarFiltro(parcial: Partial<Filtros>): void {
    this.estadoFiltros.actualizar(parcial);
  }

  onProyecto(valor: string | number | null): void {
    this.actualizarFiltro({ proyectoId: valor === null ? null : Number(valor) });
  }

  onEstado(valor: string | number | null): void {
    const grupo = esGrupoFiltro(valor) ? valor : null;
    // El filtro opera por categoría; se descarta un estado concreto previo.
    this.actualizarFiltro({ grupo, estadoId: null });
  }

  onAsignado(valor: string | number | null): void {
    if (valor === 'sin_asignar') {
      this.actualizarFiltro({ sinAsignar: true, asignadoId: null });
      return;
    }
    this.actualizarFiltro({
      sinAsignar: false,
      asignadoId: valor === null ? null : Number(valor),
    });
  }

  onTexto(valor: string): void {
    this.estadoFiltros.actualizarTexto(valor);
  }

  onDesde(valor: string): void {
    this.actualizarFiltro({ desde: valor || null });
  }

  onHasta(valor: string): void {
    this.actualizarFiltro({ hasta: valor || null });
  }

  /** Restablece todos los criterios (H-24). */
  limpiarFiltros(): void {
    this.estadoFiltros.limpiar();
  }

  // --- Utilidades ---------------------------------------------------------

  /** Clase CSS del punto de color según el grupo del estado (H-12). */
  claseEstado(ticket: Ticket): string {
    switch (ticket.estado_grupo) {
      case 'ABIERTO':
        return 'punto-estado--abierta';
      case 'EN_PROCESO':
        return 'punto-estado--en-proceso';
      default:
        return 'punto-estado--cerrada';
    }
  }

  claseInsignia(ticket: Ticket): string {
    switch (ticket.estado_grupo) {
      case 'ABIERTO':
        return 'insignia--abierta';
      case 'EN_PROCESO':
        return 'insignia--en-proceso';
      default:
        return 'insignia--cerrada';
    }
  }

  /** Iniciales del remitente para el avatar del historial (Figuras 11-13). */
  iniciales(correo: string): string {
    const local = correo.split('@')[0] ?? '';
    const partes = local.split(/[._-]+/).filter(Boolean);
    if (partes.length === 0) return '?';
    if (partes.length === 1) return partes[0]!.slice(0, 2).toUpperCase();
    return (partes[0]![0]! + partes[1]![0]!).toUpperCase();
  }

  /** Descarga el listado filtrado en CSV (H-35). */
  exportarCsv(): void {
    this.api.exportarCsv(this.filtros()).subscribe({
      next: (respuesta) => {
        const blob = respuesta.body;
        if (!blob) {
          this.errorCarga.set('No se ha podido exportar el listado.');
          return;
        }
        const nombre = nombreDesdeCabecera(respuesta.headers.get('Content-Disposition'));
        descargarBlob(blob, nombre);
      },
      error: () => this.errorCarga.set('No se ha podido exportar el listado.'),
    });
  }

  irPagina(pagina: number): void {
    if (pagina < 1 || pagina > this.totalPaginas()) return;
    this.estadoFiltros.irPagina(pagina);
  }

  cerrarSesion(): void {
    this.auth.logout();
  }
}
