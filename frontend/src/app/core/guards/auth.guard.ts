import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';
import { AlmacenToken } from '../services/almacen-token.service';

/**
 * Guarda de acceso: sólo permite entrar al cuadro de mando con una sesión
 * activa (H-31). Si no hay token, redirige a la pantalla de inicio de
 * sesión conservando la ruta solicitada.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const almacen = inject(AlmacenToken);
  const router = inject(Router);

  if (almacen.token()) return true;

  return router.createUrlTree(['/login'], {
    queryParams: { retorno: state.url },
  });
};

/**
 * Guarda de rol: restringe una ruta al administrador (gestión de usuarios y
 * bandeja de mensajes erróneos).
 */
export const adminGuard: CanActivateFn = () => {
  const almacen = inject(AlmacenToken);
  const router = inject(Router);

  const usuario = almacen.usuario() as { rol?: string } | null;
  if (usuario?.rol === 'ADMINISTRADOR') return true;

  return router.createUrlTree(['/']);
};
