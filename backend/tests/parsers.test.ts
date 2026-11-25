import { describe, expect, it } from 'vitest';
import {
  extraerIdentificador,
  identificadoresEquivalentes,
  normalizarIdentificador,
  tipoDesdeIdentificador,
} from '../src/parsers/ticket.parser.js';
import { resolverProyecto } from '../src/parsers/proyecto.resolver.js';
import { limpiarAsunto } from '../src/parsers/correo.analizador.js';

const PROYECTOS = ['Proyecto Alfa', 'Proyecto Beta', 'Proyecto Delta'];

describe('extraerIdentificador', () => {
  it('extrae el identificador del asunto (H-05)', () => {
    const resultado = extraerIdentificador('[INC-1042] Error en pasarela de pago', '');
    expect(resultado?.identificador).toBe('INC-1042');
    expect(resultado?.tipo).toBe('INCIDENCIA');
  });

  it('extrae el identificador del cuerpo', () => {
    const resultado = extraerIdentificador(
      'Re: mensaje',
      'Adjunto el detalle de la incidencia REQ-1041 para que lo revises.',
    );
    expect(resultado?.identificador).toBe('REQ-1041');
    expect(resultado?.tipo).toBe('SOLICITUD');
  });

  it('extrae el identificador con prefijo largo', () => {
    const resultado = extraerIdentificador('', 'Incidencia 3012 detectada en el proceso');
    expect(resultado?.identificador).toBe('INC-3012');
  });

  it('acepta un número de ticket suelto', () => {
    const resultado = extraerIdentificador('Aviso del ticket 4021', '');
    expect(resultado?.identificador).toBe('INC-4021');
  });

  it('devuelve null cuando no hay identificador (H-09)', () => {
    expect(extraerIdentificador('Aviso general de mantenimiento', 'sin referencia')).toBeNull();
  });

  it('no confunde un número suelto con un identificador', () => {
    expect(extraerIdentificador('La factura 20261018 está pendiente', '')).toBeNull();
  });
});

describe('normalización de identificadores', () => {
  it('normaliza a mayúsculas con guion', () => {
    expect(normalizarIdentificador('inc-1042')).toBe('INC-1042');
    expect(normalizarIdentificador(' inc_1042 ')).toBe('INC-1042');
  });

  it('rellena el número a cuatro dígitos sin distinguir el tipo', () => {
    expect(normalizarIdentificador('req-3')).toBe('REQ-0003');
    expect(normalizarIdentificador('INC-7')).toBe('INC-0007');
  });

  it('deduce el tipo a partir del prefijo', () => {
    expect(tipoDesdeIdentificador('INC-1042')).toBe('INCIDENCIA');
    expect(tipoDesdeIdentificador('REQ-1041')).toBe('SOLICITUD');
  });

  it('rechaza prefijos distintos de INC y REQ', () => {
    expect(normalizarIdentificador('SOP-4021')).toBe('');
    expect(normalizarIdentificador('TAR-4021')).toBe('');
    expect(extraerIdentificador('Aviso SOP-4021', '')).toBeNull();
    expect(extraerIdentificador('Aviso TAR-4021', '')).toBeNull();
  });

  it('compara identificadores ignorando formato y mayúsculas', () => {
    expect(identificadoresEquivalentes('inc-1042', 'INC1042')).toBe(true);
    expect(identificadoresEquivalentes('INC-1042', 'INC-1043')).toBe(false);
  });
});

describe('limpiarAsunto', () => {
  it('retira el prefijo de respuesta', () => {
    expect(limpiarAsunto('Re: Error en pasarela de pago', 'INC-1042')).toBe(
      'Error en pasarela de pago',
    );
    expect(limpiarAsunto('Fwd: Error en pasarela de pago', 'INC-1042')).toBe(
      'Error en pasarela de pago',
    );
  });

  it('retira la etiqueta con el identificador del ticket', () => {
    expect(limpiarAsunto('[INC-1042] Error en pasarela de pago', 'INC-1042')).toBe(
      'Error en pasarela de pago',
    );
    expect(limpiarAsunto('Re: [INC-1042] Error en pasarela de pago', 'INC-1042')).toBe(
      'Error en pasarela de pago',
    );
  });

  it('conserva el asunto cuando no hay nada que retirar', () => {
    expect(limpiarAsunto('Error en pasarela de pago', 'INC-1042')).toBe(
      'Error en pasarela de pago',
    );
  });

  it('cae al asunto original si al limpiarlo queda vacío', () => {
    expect(limpiarAsunto('[INC-1042]', 'INC-1042')).toBe('[INC-1042]');
  });
});

describe('resolverProyecto', () => {
  it('usa el campo proyecto explícito (H-06)', () => {
    const resultado = resolverProyecto(
      { proyectos: PROYECTOS, proyectoDeclarado: 'Proyecto Beta' },
      'Aviso',
      'cuerpo',
    );
    expect(resultado.proyecto).toBe('Proyecto Beta');
  });

  it('usa las etiquetas de cabecera', () => {
    const resultado = resolverProyecto(
      { proyectos: PROYECTOS, etiquetas: ['otro', 'Proyecto Delta'] },
      'Aviso',
      'cuerpo',
    );
    expect(resultado.proyecto).toBe('Proyecto Delta');
  });

  it('usa la etiqueta del asunto', () => {
    const resultado = resolverProyecto(
      { proyectos: PROYECTOS },
      '[Proyecto Alfa] Error en pasarela',
      'cuerpo',
    );
    expect(resultado.proyecto).toBe('Proyecto Alfa');
  });

  it('usa la mención en el cuerpo', () => {
    const resultado = resolverProyecto(
      { proyectos: PROYECTOS },
      'Aviso',
      'Esto afecta al Proyecto Delta desde anoche.',
    );
    expect(resultado.proyecto).toBe('Proyecto Delta');
  });

  it('usa el dominio del remitente', () => {
    const resultado = resolverProyecto(
      { proyectos: PROYECTOS, remitente_email: 'equipo@proyecto-beta.com' },
      'Aviso',
      'cuerpo',
    );
    expect(resultado.proyecto).toBe('Proyecto Beta');
  });

  it('devuelve null si no puede asignar el proyecto (H-03)', () => {
    const resultado = resolverProyecto(
      { proyectos: PROYECTOS, remitente_email: 'nadie@desconocido.com' },
      'Aviso',
      'cuerpo sin referencias',
    );
    expect(resultado.proyecto).toBeNull();
  });

  it('prioriza el campo proyecto sobre las etiquetas', () => {
    const resultado = resolverProyecto(
      {
        proyectos: PROYECTOS,
        proyectoDeclarado: 'Proyecto Alfa',
        etiquetas: ['Proyecto Beta'],
      },
      'Aviso',
      'cuerpo',
    );
    expect(resultado.proyecto).toBe('Proyecto Alfa');
  });
});
