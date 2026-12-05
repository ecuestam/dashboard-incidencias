import { Injectable, computed, signal } from '@angular/core';

const CLAVE_TEMA = 'tfg.tema';
export type Tema = 'claro' | 'oscuro';

/**
 * Servicio de tema claro/oscuro (H-33).
 *
 * La preferencia se guarda en `localStorage` y se aplica sobre el atributo
 * `data-tema` del elemento `<html>`, que es el selector que usa la hoja de
 * estilos global para conmutar las variables CSS del tema.
 */
@Injectable({ providedIn: 'root' })
export class TemaService {
  private readonly _tema = signal<Tema>(this.inicializar());

  readonly tema = this._tema.asReadonly();
  readonly esOscuro = computed(() => this._tema() === 'oscuro');

  constructor() {
    this.aplicar(this._tema());
  }

  alternar(): void {
    this.establecer(this._tema() === 'claro' ? 'oscuro' : 'claro');
  }

  establecer(tema: Tema): void {
    this._tema.set(tema);
    this.aplicar(tema);
    try {
      localStorage.setItem(CLAVE_TEMA, tema);
    } catch {
      /* almacenamiento no disponible: el tema sólo dura la sesión */
    }
  }

  private aplicar(tema: Tema): void {
    document.documentElement.setAttribute('data-tema', tema);
  }

  private inicializar(): Tema {
    try {
      const guardada = localStorage.getItem(CLAVE_TEMA);
      if (guardada === 'claro' || guardada === 'oscuro') return guardada;
    } catch {
      /* sin acceso al almacenamiento */
    }
    return 'claro';
  }
}
