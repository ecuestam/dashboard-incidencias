import type { NextFunction, Request, Response } from 'express';
import type { Db } from '../db/connection.js';
import type { Rol, UsuarioPublico } from '../domain/types.js';
import { ServicioAuth } from '../services/auth.service.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      usuario?: UsuarioPublico;
    }
  }
}

/**
 * Middleware de autenticación por token JWT (H-31).
 * Añade `req.usuario` cuando el token es válido.
 */
export function autenticado(db: Db) {
  const servicio = new ServicioAuth(db);

  return (req: Request, res: Response, next: NextFunction): void => {
    const cabecera = req.headers.authorization;
    if (!cabecera?.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'NO_AUTENTICADO',
        mensaje: 'Se requiere un token de sesión válido.',
      });
      return;
    }

    const token = cabecera.slice('Bearer '.length).trim();
    const usuario = servicio.usuarioDesdeToken(token);
    if (!usuario) {
      res.status(401).json({
        error: 'TOKEN_INVALIDO',
        mensaje: 'La sesión no es válida o ha caducado.',
      });
      return;
    }

    req.usuario = usuario;
    next();
  };
}

/** Middleware de autorización por rol (administrador vs gestor). */
export function requiereRol(...roles: Rol[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const usuario = req.usuario;
    if (!usuario) {
      res.status(401).json({
        error: 'NO_AUTENTICADO',
        mensaje: 'Se requiere un token de sesión válido.',
      });
      return;
    }
    if (!roles.includes(usuario.rol)) {
      res.status(403).json({
        error: 'SIN_PERMISOS',
        mensaje: `Esta operación requiere uno de los roles: ${roles.join(', ')}.`,
      });
      return;
    }
    next();
  };
}
