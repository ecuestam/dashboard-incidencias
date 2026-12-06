import { describe, expect, it } from 'vitest';
import { FechaCortaPipe } from './fecha-corta.pipe';
import { TiempoRelativoPipe } from './tiempo-relativo.pipe';

describe('TiempoRelativoPipe', () => {
  const pipe = new TiempoRelativoPipe();
  const ahora = new Date(2026, 9, 18, 12, 30); // 18/10/2026 12:30

  it('muestra «Hace X min» para los minutos recientes', () => {
    expect(pipe.transform('2026-10-18 12:20', ahora)).toBe('Hace 10 min');
    expect(pipe.transform('2026-10-18 12:29', ahora)).toBe('Hace 1 min');
  });

  it('muestra «Hace X horas» para el mismo día', () => {
    expect(pipe.transform('2026-10-18 10:30', ahora)).toBe('Hace 2 horas');
    expect(pipe.transform('2026-10-18 11:30', ahora)).toBe('Hace 1 hora');
  });

  it('muestra «Ayer» para el día anterior', () => {
    expect(pipe.transform('2026-10-17 12:30', ahora)).toBe('Ayer');
  });

  it('muestra los días transcurridos', () => {
    expect(pipe.transform('2026-10-15 12:30', ahora)).toBe('Hace 3 días');
  });

  it('devuelve un guion para valores vacíos', () => {
    expect(pipe.transform(null, ahora)).toBe('—');
    expect(pipe.transform('', ahora)).toBe('—');
  });
});

describe('FechaCortaPipe', () => {
  const pipe = new FechaCortaPipe();

  it('formatea la marca temporal como en el prototipo', () => {
    expect(pipe.transform('2026-10-18 12:30')).toBe('18/10/2026 12:30');
  });

  it('devuelve un guion para valores vacíos', () => {
    expect(pipe.transform(null)).toBe('—');
  });
});
