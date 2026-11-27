import type { CorreoEntrada } from '../domain/types.js';

/**
 * Contrato de los proveedores de correo (RNF5).
 *
 * El plan de trabajo exige que la estructura sea modular y que «permita en
 * el futuro incorporar nuevos orígenes de ingesta de correo». La ingesta
 * depende de esta interfaz, nunca de una implementación concreta, de modo
 * que sustituir el mock por la API real de Gmail (o por un webhook de
 * cualquier otra plataforma de ticketing) no afecta al resto del sistema.
 */
export interface ProveedorCorreo {
  /** Identificador legible del proveedor: "mock" | "gmail". */
  readonly nombre: string;

  /** Devuelve los correos disponibles para procesar. */
  listar(opciones?: ListarCorreosOptions): Promise<CorreoEntrada[]>;
}

export interface ListarCorreosOptions {
  /** Número máximo de correos a devolver. */
  limite?: number;
  /** Sólo correos recibidos después de esta marca (ISO o formato de fecha). */
  desde?: string | null;
}
