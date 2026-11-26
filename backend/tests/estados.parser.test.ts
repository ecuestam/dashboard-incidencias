import { describe, expect, it } from 'vitest';
import { clasificarEstado, grupoDeEstado } from '../src/parsers/estados.parser.js';

/**
 * Batería de clasificación de estados (H-08).
 *
 * Cada caso representa un fragmento real de correo de una plataforma de
 * ticketing. El verificador exige que el estado se determine por el
 * significado del texto, no por una coincidencia literal.
 */
describe('clasificarEstado', () => {
  it('detecta un ticket recién abierto', () => {
    expect(clasificarEstado('Se ha creado el ticket. Hola equipo de soporte,')).toBe('Abierto');
  });

  it('detecta una incidencia en proceso de trabajo', () => {
    expect(
      clasificarEstado('Estamos trabajando en la revisión del contrato con la pasarela.'),
    ).toBe('En proceso');
  });

  it('detecta una incidencia pendiente de información', () => {
    expect(
      clasificarEstado('necesitamos que nos facilites el identificador. Quedamos a la espera.'),
    ).toBe('Pendiente');
  });

  it('detecta una incidencia resuelta', () => {
    expect(
      clasificarEstado('La descarga de facturas en PDF ha sido solucionada y ya está disponible.'),
    ).toBe('Resuelto');
  });

  it('detecta una incidencia cerrada', () => {
    expect(
      clasificarEstado('Tras comprobar las pruebas, procedemos al cierre definitivo de la incidencia.'),
    ).toBe('Cerrado');
  });

  it('no confunde "pendiente" con "resuelto" cuando ambos aparecen', () => {
    const texto =
      'El error ha sido corregido, pero queda pendiente de validar con el cliente. ' +
      'Se ha solucionado la causa raíz.';
    // Ambas señales aparecen: gana la que acumula más coincidencias (2 frente a 1).
    expect(clasificarEstado(texto)).toBe('Resuelto');
  });

  it('es insensible a mayúsculas y acentos', () => {
    expect(clasificarEstado('INCIDENCIA CERRADA')).toBe('Cerrado');
    expect(clasificarEstado('incidencia cerrada')).toBe('Cerrado');
    expect(clasificarEstado('Incidencia Cerrada')).toBe('Cerrado');
  });

  it('no produce falsos positivos con palabras que contienen el término', () => {
    // "adversario" contiene "versario" pero no debe marcar nada como cerrado.
    expect(clasificarEstado('El usuario adversario ha enviado una consulta nueva')).toBe('Abierto');
  });

  it('devuelve Abierto por defecto si no hay ninguna señal', () => {
    expect(clasificarEstado('Buenos días, ¿podéis echar un vistazo a la consulta?')).toBe('Abierto');
  });

  it('devuelve Abierto si el texto está vacío', () => {
    expect(clasificarEstado('')).toBe('Abierto');
  });

  it('clasifica "en proceso" por encima de "abierto" cuando ambas señales aparecen', () => {
    expect(clasificarEstado('Nuevo ticket abierto, ya estamos trabajando en él')).toBe('En proceso');
  });
});

describe('grupoDeEstado', () => {
  it('agrupa los estados según los tres bloques de los contadores (H-13)', () => {
    expect(grupoDeEstado('Abierto')).toBe('ABIERTO');
    expect(grupoDeEstado('En proceso')).toBe('EN_PROCESO');
    expect(grupoDeEstado('Pendiente')).toBe('EN_PROCESO');
    expect(grupoDeEstado('Resuelto')).toBe('CERRADO');
    expect(grupoDeEstado('Cerrado')).toBe('CERRADO');
  });
});
