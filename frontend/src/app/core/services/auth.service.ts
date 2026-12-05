import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, map, of, tap, throwError } from 'rxjs';
import type { Sesion, Usuario } from '../models/modelos';
import { AlmacenToken } from './almacen-token.service';

/**
 * Servicio de autenticación (H-31, H-32).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly almacen = inject(AlmacenToken);

  private readonly _usuario = signal<Usuario | null>(this.almacen.usuario() as Usuario | null);
  private readonly _cargando = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly usuario = this._usuario.asReadonly();
  readonly cargando = this._cargando.asReadonly();
  readonly error = this._error.asReadonly();
  readonly autenticado = computed(() => this._usuario() !== null);
  readonly esAdministrador = computed(() => this._usuario()?.rol === 'ADMINISTRADOR');

  /** Inicia sesión. Devuelve `true` si la autenticación es correcta. */
  login(correo: string, password: string): Observable<boolean> {
    this._cargando.set(true);
    this._error.set(null);

    return this.http.post<Sesion>('/api/auth/login', { correo, password }).pipe(
      map((sesion) => {
        this.almacen.guardar(sesion.token, sesion.usuario);
        this._usuario.set(sesion.usuario);
        return true;
      }),
      catchError((error: HttpErrorResponse) => {
        this._error.set(
          error.status === 401
            ? 'Credenciales no válidas. Revisa el correo o la contraseña.'
            : 'No se ha podido iniciar sesión. Inténtalo de nuevo.',
        );
        return of(false);
      }),
      tap(() => this._cargando.set(false)),
    );
  }

  /** Cierra sesión invalidando el token local (H-32). */
  logout(): void {
    this.http.post('/api/auth/logout', {}).subscribe({
      complete: () => this.finalizarLogout(),
      error: () => this.finalizarLogout(),
    });
  }

  private finalizarLogout(): void {
    this.almacen.limpiar();
    this._usuario.set(null);
    void this.router.navigate(['/login']);
  }

  /** Comprueba con el servidor que la sesión guardada sigue siendo válida. */
  verificarSesion(): Observable<boolean> {
    if (!this.almacen.token()) {
      return of(false);
    }
    return this.http.get<{ usuario: Usuario }>('/api/auth/me').pipe(
      map((respuesta) => {
        this._usuario.set(respuesta.usuario);
        this.almacen.guardar(this.almacen.token() ?? '', respuesta.usuario);
        return true;
      }),
      catchError(() => {
        this.almacen.limpiar();
        this._usuario.set(null);
        return of(false);
      }),
    );
  }

  limpiarError(): void {
    this._error.set(null);
  }
}
