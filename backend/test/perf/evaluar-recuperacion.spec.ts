import { describe, expect, it } from 'vitest';
import { evaluarRecuperacion } from '../../perf/lib/evaluar-recuperacion.js';

describe('evaluarRecuperacion', () => {
  it('no declara recuperación si la referencia normal y la recuperación superan el SLO de errores', () => {
    const resultado = evaluarRecuperacion(
      { p95: 400, tasaErrores: 0.02 },
      { p95: 420, tasaErrores: 0.015 },
      500,
      0.01,
    );

    expect(resultado.normalCumpleSlo).toBe(false);
    expect(resultado.recuperacionCumpleSlo).toBe(false);
    expect(resultado.latenciaRecuperada).toBe(true);
    expect(resultado.recuperada).toBe(false);
  });

  it('declara recuperación si ambas fases cumplen los SLO y la latencia vuelve al rango normal', () => {
    const resultado = evaluarRecuperacion(
      { p95: 450, tasaErrores: 0.005 },
      { p95: 480, tasaErrores: 0.009 },
      500,
      0.01,
    );

    expect(resultado.normalCumpleSlo).toBe(true);
    expect(resultado.recuperacionCumpleSlo).toBe(true);
    expect(resultado.latenciaRecuperada).toBe(true);
    expect(resultado.recuperada).toBe(true);
  });

  it('no declara recuperación cuando la latencia cumple el SLO absoluto pero supera 1.2 veces la referencia', () => {
    const resultado = evaluarRecuperacion(
      { p95: 300, tasaErrores: 0.005 },
      { p95: 400, tasaErrores: 0.005 },
      500,
      0.01,
    );

    expect(resultado.normalCumpleSlo).toBe(true);
    expect(resultado.recuperacionCumpleSlo).toBe(true);
    expect(resultado.latenciaRecuperada).toBe(false);
    expect(resultado.recuperada).toBe(false);
  });
});
