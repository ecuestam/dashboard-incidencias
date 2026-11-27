import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';
import { logger } from '../utils/logger.js';

/**
 * Middleware de validación con Zod.
 * Los esquemas se declaran junto a cada ruta y la validación ocurre antes
 * de que el controlador toque la base de datos.
 */
export function validar<T>(esquema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const resultado = esquema.safeParse({
      body: req.body as unknown,
      query: req.query as unknown,
      params: req.params as unknown,
    });

    if (!resultado.success) {
      const detalle = resultado.error.issues.map((issue) => ({
        campo: issue.path.join('.') || '(raíz)',
        mensaje: issue.message,
      }));
      // H-04: la anomalía queda registrada en el log del sistema sin
      // interrumpir la ejecución ni alterar la base de datos.
      logger.warn('Petición rechazada por validación de formato', {
        ruta: req.originalUrl,
        metodo: req.method,
        detalle,
      });
      res.status(400).json({
        error: 'PAYLOAD_INVALIDO',
        mensaje: 'La solicitud no cumple el formato esperado.',
        detalle,
      });
      return;
    }

    res.locals['validados'] = resultado.data;
    next();
  };
}

/**
 * Acceso tipado a los datos ya validados por el middleware `validar`.
 * Evita las aserciones `as any` dispersas por los controladores.
 */
export function datosValidados<T>(res: Response): T {
  return res.locals['validados'] as T;
}

/** Errores de negocio previstos, con código HTTP asociado. */
export class ErrorHttp extends Error {
  constructor(
    readonly codigo: string,
    readonly mensaje: string,
    readonly estado: number,
  ) {
    super(mensaje);
    this.name = 'ErrorHttp';
  }
}

/** Manejador central de errores: normaliza la respuesta JSON. */
export function manejadorErrores(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ErrorHttp) {
    res.status(error.estado).json({ error: error.codigo, mensaje: error.mensaje });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: 'PAYLOAD_INVALIDO',
      mensaje: 'La solicitud no cumple el formato esperado.',
      detalle: error.issues.map((issue) => ({
        campo: issue.path.join('.') || '(raíz)',
        mensaje: issue.message,
      })),
    });
    return;
  }

  // H-04: un cuerpo mal formado (JSON corrupto o URL-encoded inválido) es un
  // error del cliente, no un fallo del servidor. En body-parser 2.x (Express 5)
  // el fallo de análisis de JSON se propaga como `SyntaxError` sin código HTTP.
  const tipoError = (error as { type?: string }).type;
  const esErrorDeParseo =
    error instanceof SyntaxError ||
    tipoError === 'entity.parse.failed' ||
    tipoError === 'entity.too.large';

  if (esErrorDeParseo) {
    logger.warn('Cuerpo de la petición no interpretable', {
      ruta: req.originalUrl,
      tipo: tipoError ?? 'syntax',
    });
    res.status(400).json({
      error: 'PAYLOAD_INVALIDO',
      mensaje: 'El cuerpo de la petición no es un JSON o URL-encoded válido.',
    });
    return;
  }

  const mensaje = error instanceof Error ? error.message : 'Error interno del servidor.';
  logger.error('Error no controlado', {
    mensaje,
    stack: error instanceof Error ? error.stack : undefined,
  });

  res.status(500).json({ error: 'ERROR_INTERNO', mensaje });
}

/** Envuelve un handler asíncrono para propagar los rechazos a Express 5. */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void fn(req, res, next).catch(next);
  };
}
