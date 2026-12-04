import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { TemaService } from '../../core/services/tema.service';

/**
 * Pantalla de inicio de sesión (H-31 · Figuras 5 y 6 del plan de trabajo).
 *
 * Reproduce la maqueta: tarjeta blanca centrada, icono circular azul,
 * título «Gestión de Incidencias», campos de correo y contraseña con
 * visibilidad conmutable, enlace de recuperación, botón principal y aviso
 * «Acceso restringido a personal autorizado». En el estado de error se
 * muestra el aviso rojo y se marcan los campos con borde rojo (Figura 6).
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly tema = inject(TemaService);

  correo = 'admin@empresa.com';
  password = '';
  readonly mostrarPassword = signal(false);
  readonly attempting = signal(false);

  constructor() {
    this.auth.limpiarError();
  }

  get error(): string | null {
    return this.auth.error();
  }

  async entrar(): Promise<void> {
    if (!this.correo.trim() || !this.password) {
      return;
    }
    this.attempting.set(true);
    const correcto = await new Promise<boolean>((resolve) => {
      this.auth.login(this.correo.trim(), this.password).subscribe((ok) => resolve(ok));
    });
    this.attempting.set(false);

    if (correcto) {
      const retorno = new URLSearchParams(window.location.search).get('retorno');
      await this.router.navigateByUrl(retorno ?? '/');
    }
  }

  alternarVisibilidad(): void {
    this.mostrarPassword.update((visible) => !visible);
  }
}
