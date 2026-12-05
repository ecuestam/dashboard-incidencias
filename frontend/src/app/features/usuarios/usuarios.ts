import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import type { Usuario } from '../../core/models/modelos';
import { AuthService } from '../../core/services/auth.service';

/**
 * Gestión de usuarios (disponible sólo para el administrador).
 *
 * Permite consultar el listado, crear usuarios nuevos y cambiar su rol o
 * su estado. Es la contrapartida del botón «Gestión de Usuarios» de la
 * Figura 7 del plan de trabajo.
 */
@Component({
  selector: 'app-usuarios',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './usuarios.html',
  styleUrl: './usuarios.scss',
})
export class UsuariosComponent {
  private readonly http = inject(HttpClient);
  readonly auth = inject(AuthService);

  readonly usuarios = signal<Usuario[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly mostrandoFormulario = signal(false);

  nuevoNombre = '';
  nuevoCorreo = '';
  nuevoRol: 'ADMINISTRADOR' | 'GESTOR' = 'GESTOR';
  nuevoPassword = '';

  constructor() {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.http.get<{ usuarios: Usuario[] }>('/api/usuarios').subscribe({
      next: (respuesta) => {
        this.usuarios.set(respuesta.usuarios);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No se ha podido cargar el listado de usuarios.');
        this.cargando.set(false);
      },
    });
  }

  crear(): void {
    if (!this.nuevoNombre.trim() || !this.nuevoCorreo.trim() || this.nuevoPassword.length < 6) {
      this.error.set('Revisa los campos: el nombre y el correo son obligatorios y la contraseña debe tener al menos 6 caracteres.');
      return;
    }

    this.http
      .post('/api/usuarios', {
        nombre: this.nuevoNombre.trim(),
        correo: this.nuevoCorreo.trim(),
        rol: this.nuevoRol,
        password: this.nuevoPassword,
      })
      .subscribe({
        next: () => {
          this.aviso.set(`Usuario «${this.nuevoNombre.trim()}» creado correctamente.`);
          this.error.set(null);
          this.nuevoNombre = '';
          this.nuevoCorreo = '';
          this.nuevoPassword = '';
          this.mostrandoFormulario.set(false);
          this.cargar();
        },
        error: (respuesta) => {
          this.error.set(
            respuesta?.error?.mensaje ?? 'No se ha podido crear el usuario.',
          );
        },
      });
  }

  alternarActivo(usuario: Usuario): void {
    this.http
      .patch(`/api/usuarios/${usuario.id}`, { activo: usuario.activo !== 1 })
      .subscribe({
        next: () => {
          this.aviso.set(`Estado de «${usuario.nombre}» actualizado.`);
          this.cargar();
        },
        error: () => this.error.set('No se ha podido actualizar el usuario.'),
      });
  }

  eliminar(usuario: Usuario): void {
    if (!confirm(`¿Eliminar definitivamente a «${usuario.nombre}»?`)) return;

    this.http.delete(`/api/usuarios/${usuario.id}`).subscribe({
      next: () => {
        this.aviso.set(`Usuario «${usuario.nombre}» eliminado.`);
        this.cargar();
      },
      error: (respuesta) => {
        this.error.set(respuesta?.error?.mensaje ?? 'No se ha podido eliminar el usuario.');
      },
    });
  }
}
