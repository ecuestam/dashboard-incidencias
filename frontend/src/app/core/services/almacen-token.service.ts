import { Injectable, computed, signal } from '@angular/core';

/**
 * Almacén del token de sesión (H-31, H-32).
 *
 * El token se guarda en `localStorage` para que la sesión sobreviva a una
 * recarga de la página. Se mantiene además en un `signal` para que los
 * componentes reaccionen de forma inmediata al inicio y al cierre de sesión.
 */
const CLAVE_TOKEN = 'tfg.token';
const CLAVE_USUARIO = 'tfg.usuario';

@Injectable({ providedIn: 'root' })
export class AlmacenToken {
  private readonly _token = signal<string | null>(this.leerToken());
  private readonly _usuario = signal<unknown>(this.leerUsuario());

  readonly token = this._token.asReadonly();
  readonly usuario = this._usuario.asReadonly();
  readonly autenticado = computed(() => this._token() !== null);

  guardar(token: string, usuario: unknown): void {
    localStorage.setItem(CLAVE_TOKEN, token);
    localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
    this._token.set(token);
    this._usuario.set(usuario);
  }

  limpiar(): void {
    localStorage.removeItem(CLAVE_TOKEN);
    localStorage.removeItem(CLAVE_USUARIO);
    this._token.set(null);
    this._usuario.set(null);
  }

  private leerToken(): string | null {
    try {
      return localStorage.getItem(CLAVE_TOKEN);
    } catch {
      return null;
    }
  }

  private leerUsuario(): unknown {
    try {
      const bruto = localStorage.getItem(CLAVE_USUARIO);
      return bruto ? JSON.parse(bruto) : null;
    } catch {
      return null;
    }
  }
}
