import { HttpClient, HttpParams, type HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  DetalleTicket,
  Estadisticas,
  Estado,
  Filtros,
  ListadoTickets,
  MensajeErroneo,
  Proyecto,
  Usuario,
} from '../models/modelos';

/**
 * Cliente de la API REST del backend.
 *
 * Centraliza la construcción de los parámetros de filtrado multicriterio
 * (H-19 … H-23) para que el cuadro de mando y la exportación CSV apliquen
 * exactamente los mismos criterios (H-35).
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api';

  // --- Catálogos ---------------------------------------------------------
  listarProyectos(): Observable<{ proyectos: Proyecto[] }> {
    return this.http.get<{ proyectos: Proyecto[] }>(`${this.base}/catalogos/proyectos`);
  }

  listarEstados(): Observable<{ estados: Estado[] }> {
    return this.http.get<{ estados: Estado[] }>(`${this.base}/catalogos/estados`);
  }

  listarUsuarios(): Observable<{ usuarios: Usuario[] }> {
    return this.http.get<{ usuarios: Usuario[] }>(`${this.base}/catalogos/usuarios`);
  }

  estadisticas(): Observable<Estadisticas> {
    return this.http.get<Estadisticas>(`${this.base}/catalogos/estadisticas`);
  }

  // --- Tickets -----------------------------------------------------------
  listarTickets(filtros: Filtros): Observable<ListadoTickets> {
    return this.http.get<ListadoTickets>(`${this.base}/tickets`, {
      params: this.parametrosFiltro(filtros),
    });
  }

  /** `numero` es el número público del ticket (`1047`), no la clave interna. */
  detalleTicket(numero: number): Observable<DetalleTicket> {
    return this.http.get<DetalleTicket>(`${this.base}/tickets/${numero}`);
  }

  asignarTicket(numero: number, usuarioId: number | null): Observable<unknown> {
    return this.http.post(`${this.base}/tickets/${numero}/asignar`, { usuarioId });
  }

  cambiarEstadoTicket(numero: number, estado: string): Observable<unknown> {
    return this.http.post(`${this.base}/tickets/${numero}/estado`, { estado });
  }

  anadirMensaje(numero: number, cuerpo: string, asunto?: string): Observable<unknown> {
    return this.http.post(`${this.base}/tickets/${numero}/mensajes`, { cuerpo, asunto });
  }

  resumirTicket(numero: number): Observable<unknown> {
    return this.http.post(`${this.base}/tickets/${numero}/resumir`, {});
  }

  /**
   * Descarga el CSV del listado filtrado (H-35).
   * Se pide como blob para que el interceptor adjunte el token de sesión;
   * un enlace directo a esta URL viajaría sin `Authorization`.
   */
  exportarCsv(filtros: Filtros): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/tickets/export.csv`, {
      params: this.parametrosFiltro(filtros),
      responseType: 'blob',
      observe: 'response',
    });
  }

  // --- Bandeja de errores -------------------------------------------------
  listarMensajesErroneos(soloPendientes = false): Observable<{ mensajes: MensajeErroneo[] }> {
    const params = soloPendientes ? new HttpParams().set('pendientes', 'true') : undefined;
    return this.http.get<{ mensajes: MensajeErroneo[] }>(`${this.base}/mensajes-erroneos`, {
      params,
    });
  }

  revisarMensajeErroneo(id: number): Observable<unknown> {
    return this.http.post(`${this.base}/mensajes-erroneos/${id}/revisar`, {});
  }

  reintentarMensajeErroneo(id: number): Observable<unknown> {
    return this.http.post(`${this.base}/mensajes-erroneos/${id}/reintentar`, {});
  }

  eliminarMensajeErroneo(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/mensajes-erroneos/${id}`);
  }

  // --- Módulo de IA -------------------------------------------------------
  saludIA(): Observable<{ disponible: boolean; detalle: Record<string, unknown> | null }> {
    return this.http.get<{ disponible: boolean; detalle: Record<string, unknown> | null }>(
      `${this.base}/ia/salud`,
    );
  }

  // --- Ingesta ------------------------------------------------------------
  simularIngesta(sinIA = false): Observable<unknown> {
    return this.http.post(`${this.base}/ingesta/mock`, { sinIA });
  }

  private parametrosFiltro(filtros: Filtros): HttpParams {
    return parametrosDeFiltro(filtros);
  }
}

/** Serializa los criterios del cuadro de mando a la query de listado y CSV. */
export function parametrosDeFiltro(filtros: Filtros): HttpParams {
  let params = new HttpParams();
  if (filtros.proyectoId !== null) params = params.set('proyectoId', filtros.proyectoId);
  if (filtros.estadoId !== null) params = params.set('estadoId', filtros.estadoId);
  if (filtros.grupo) params = params.set('grupo', filtros.grupo);
  if (filtros.sinAsignar) params = params.set('asignadoId', 'sin_asignar');
  else if (filtros.asignadoId !== null) params = params.set('asignadoId', filtros.asignadoId);
  if (filtros.desde) params = params.set('desde', filtros.desde);
  if (filtros.hasta) params = params.set('hasta', filtros.hasta);
  if (filtros.texto.trim()) params = params.set('q', filtros.texto.trim());
  params = params.set('orden', filtros.orden);
  params = params.set('dir', filtros.direccion);
  params = params.set('pagina', filtros.pagina);
  params = params.set('tamano', filtros.tamano);
  return params;
}
