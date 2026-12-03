import { Routes } from '@angular/router';
import { adminGuard, authGuard } from './core/guards/auth.guard';

/**
 * Rutas de la aplicación.
 *
 *  · `/login`      → pantalla de inicio de sesión (pública)
 *  · `/`           → cuadro de mando (requiere sesión)
 *  · `/tickets/:numero` → detalle del ticket (requiere sesión).
 *    El parámetro es el número público (`1047` en INC-1047), no la clave interna.
 *  · `/usuarios`   → gestión de usuarios (administrador)
 *  · `/erroneos`   → bandeja de correos erróneos (administrador)
 */
export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login').then((m) => m.LoginComponent),
    title: 'Iniciar sesión · Gestión de Incidencias',
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.DashboardComponent),
    title: 'Cuadro de mando · Gestión de Incidencias',
  },
  {
    path: 'tickets/:numero',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/ticket-detalle/ticket-detalle').then((m) => m.TicketDetalleComponent),
    title: 'Detalle del ticket · Gestión de Incidencias',
  },
  {
    path: 'usuarios',
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./features/usuarios/usuarios').then((m) => m.UsuariosComponent),
    title: 'Gestión de usuarios · Gestión de Incidencias',
  },
  {
    path: 'erroneos',
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./features/errores/errores').then((m) => m.ErroresComponent),
    title: 'Correos erróneos · Gestión de Incidencias',
  },
  { path: '**', redirectTo: '' },
];
