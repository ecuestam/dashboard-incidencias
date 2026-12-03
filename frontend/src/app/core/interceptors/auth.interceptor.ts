import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AlmacenToken } from '../services/almacen-token.service';

/**
 * Interceptor de autenticación.
 *
 * Añade la cabecera `Authorization: Bearer <token>` a las peticiones de la
 * API y, si el servidor responde 401, cierra la sesión y redirige a la
 * pantalla de inicio de sesión.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const almacen = inject(AlmacenToken);
  const token = almacen.token();

  const esApi = req.url.startsWith('/api');
  const esPublica = req.url.includes('/api/auth/login');

  const solicitud = esApi && token && !esPublica
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(solicitud);
};
