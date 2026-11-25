import { getConfig } from '../config/env.js';

type Nivel = 'debug' | 'info' | 'warn' | 'error';

const ORDEN: Record<Nivel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function nivelActivo(): number {
  return ORDEN[getConfig().logLevel] ?? ORDEN.info;
}

function emitir(nivel: Nivel, mensaje: string, meta?: unknown): void {
  if (ORDEN[nivel] < nivelActivo()) return;

  const marca = new Date().toISOString();
  const prefijo = `[${marca}] ${nivel.toUpperCase().padEnd(5)}`;

  if (nivel === 'error') {
    console.error(prefijo, mensaje, meta ?? '');
    return;
  }
  if (nivel === 'warn') {
    console.warn(prefijo, mensaje, meta ?? '');
    return;
  }
  console.log(prefijo, mensaje, meta ?? '');
}

export const logger = {
  debug: (mensaje: string, meta?: unknown) => emitir('debug', mensaje, meta),
  info: (mensaje: string, meta?: unknown) => emitir('info', mensaje, meta),
  warn: (mensaje: string, meta?: unknown) => emitir('warn', mensaje, meta),
  error: (mensaje: string, meta?: unknown) => emitir('error', mensaje, meta),
};
