import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { FiltrosService } from './filtros.service';
import { FILTROS_VACIOS } from '../models/modelos';

describe('FiltrosService', () => {
  function crearServicio(): FiltrosService {
    TestBed.configureTestingModule({});
    return TestBed.inject(FiltrosService);
  }

  it('arranca sin ningún criterio activo', () => {
    const servicio = crearServicio();
    expect(servicio.filtros()).toEqual(FILTROS_VACIOS);
    expect(servicio.activos()).toBe(0);
  });

  it('cuenta los criterios activos (H-25)', () => {
    const servicio = crearServicio();
    servicio.actualizar({ proyectoId: 1 });
    servicio.actualizar({ estadoId: 2 });
    expect(servicio.activos()).toBe(2);
  });

  it('cuenta la categoría de estado como un único criterio', () => {
    const servicio = crearServicio();
    servicio.actualizar({ grupo: 'EN_PROCESO', estadoId: 4 });
    expect(servicio.activos()).toBe(1);
    expect(servicio.filtros().grupo).toBe('EN_PROCESO');
  });

  it('cuenta el rango de fechas como un único criterio', () => {
    const servicio = crearServicio();
    servicio.actualizar({ desde: '2026-10-01', hasta: '2026-10-18' });
    expect(servicio.activos()).toBe(1);
  });

  it('no cuenta el texto vacío como criterio activo', () => {
    const servicio = crearServicio();
    servicio.actualizarTexto('   ');
    expect(servicio.activos()).toBe(0);
  });

  it('reinicia la página al cambiar un criterio', () => {
    const servicio = crearServicio();
    servicio.actualizar({ pagina: 4 });
    servicio.actualizar({ proyectoId: 1 });
    expect(servicio.filtros().pagina).toBe(1);
  });

  it('limpia todos los criterios (H-24)', () => {
    const servicio = crearServicio();
    servicio.actualizar({ proyectoId: 1, estadoId: 3 });
    servicio.actualizarTexto('INC-1042');
    servicio.limpiar();

    expect(servicio.filtros()).toEqual(FILTROS_VACIOS);
    expect(servicio.textoBusqueda()).toBe('');
    expect(servicio.activos()).toBe(0);
  });
});
