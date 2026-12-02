import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AlmacenToken } from './core/services/almacen-token.service';
import { TemaService } from './core/services/tema.service';

/**
 * Componente raíz.
 *
 * Se limita a proyectar el enrutador. Al inyectarse `TemaService` y
 * `AlmacenToken` se garantiza que el tema se aplique al documento y que la
 * sesión guardada en `localStorage` esté disponible desde el primer momento.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {
  constructor() {
    inject(TemaService);
    inject(AlmacenToken);
  }
}
