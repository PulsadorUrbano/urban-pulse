import { describe, expect, it } from 'vitest';
import {
  analizarLineaBase,
  construirPayloadIncidencia,
  construirPayloadRegistro,
  evaluarSaturacion,
  extraerMetricasWarmup,
  resumenWarmupMarkdown,
} from '../../perf/lib/metricas.js';

describe('metricas de rendimiento k6 (monolito)', () => {
  it('extrae y formatea la peticion de arranque en frio desde las metricas Gauge', () => {
    const data = {
      metrics: {
        warmup_duration_ms: { values: { value: 185.4 } },
        warmup_status: { values: { value: 200 } },
        warmup_wait_s: { values: { value: 2 } },
      },
      setup_data: {
        warmup: { method: 'GET', path: '/categories' },
      },
    };

    const extraido = extraerMetricasWarmup(data, 'GET', '/health', 2);
    expect(extraido).toEqual({
      method: 'GET',
      path: '/categories',
      status: 200,
      durationMs: 185.4,
      ok: true,
      waitSeconds: 2,
    });

    const md = resumenWarmupMarkdown(data, 'GET', '/health', 2);
    expect(md).toContain('GET /categories');
    expect(md).toContain('200 (OK)');
    expect(md).toContain('185.4 ms');
    expect(md).toContain('2 s');
  });

  it('excluye endpoints con errores de las conclusiones de linea base (#186)', () => {
    const resultado = analizarLineaBase([
      {
        id: 'incidents',
        endpoint: 'GET /incidents?limit=10',
        p50: 1,
        p95: 2,
        p99: 3,
        peticiones: 500,
        errores: 500,
        tasaErrores: 1,
        peticionesPorSegundo: 4.1,
        ratio: 3,
      },
      {
        id: 'auth_login',
        endpoint: 'POST /auth/login',
        p50: 70,
        p95: 120,
        p99: 180,
        peticiones: 1200,
        errores: 0,
        tasaErrores: 0,
        peticionesPorSegundo: 10,
        ratio: 2.57,
      },
      {
        id: 'categories',
        endpoint: 'GET /categories',
        p50: 5,
        p95: 15,
        p99: 45,
        peticiones: 6000,
        errores: 0,
        tasaErrores: 0,
        peticionesPorSegundo: 50,
        ratio: 9,
      },
    ]);

    expect(resultado.validas).toHaveLength(2);
    expect(resultado.conErrores).toHaveLength(1);
    expect(resultado.masLento?.id).toBe('auth_login');
    expect(resultado.menorThroughput?.id).toBe('auth_login');
    expect(resultado.mayorRatioCola?.id).toBe('categories');
    expect(resultado.coinciden).toBe(true);
  });

  it('detecta degradacion, incumplimiento de SLO y capacidad maxima en saturacion (#187)', () => {
    const evalSat = evaluarSaturacion(
      [
        { etiqueta: '10 VUs', carga: 10, reqPerSec: 120, p50: 20, p95: 40, p99: 60, peticiones: 14400, errores: 0, tasaErrores: 0, descartadas: 0 },
        { etiqueta: '25 VUs', carga: 25, reqPerSec: 260, p50: 35, p95: 75, p99: 110, peticiones: 31200, errores: 0, tasaErrores: 0, descartadas: 0 },
        { etiqueta: '50 VUs', carga: 50, reqPerSec: 270, p50: 90, p95: 220, p99: 350, peticiones: 32400, errores: 0, tasaErrores: 0, descartadas: 0 },
        { etiqueta: '100 VUs', carga: 100, reqPerSec: 265, p50: 280, p95: 620, p99: 900, peticiones: 31800, errores: 400, tasaErrores: 0.0125, descartadas: 0 },
      ],
      500,
      0.01,
    );

    expect(evalSat.referenciaP95).toBe(40);
    expect(evalSat.puntoDegradacion?.etiqueta).toBe('25 VUs');
    expect(evalSat.puntoIncumplimientoSlo?.etiqueta).toBe('100 VUs');
    expect(evalSat.capacidadBajoSlo?.etiqueta).toBe('50 VUs');
  });

  it('genera payloads de registro validos para RegisterCitizenPipe del monolito', () => {
    const body = construirPayloadRegistro('k6reg', 'abc123', 99, 12345, 'K6PerfPass123!');
    expect(body.username).toMatch(/^[a-zA-Z0-9._-]{3,30}$/);
    expect(body.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    expect(Buffer.byteLength(body.password, 'utf8')).toBeGreaterThanOrEqual(8);
    expect(Buffer.byteLength(body.password, 'utf8')).toBeLessThanOrEqual(72);
    expect(Object.keys(body).sort()).toEqual(['email', 'password', 'username']);
  });

  it('genera payloads de incidencia validos para CreateIncidentPipe del monolito (sin address)', () => {
    const catId = '11111111-1111-4111-8111-111111111111';
    const body = construirPayloadIncidencia(7, [catId], () => 0.5);
    expect(Array.from(body.title).length).toBeGreaterThanOrEqual(4);
    expect(Array.from(body.title).length).toBeLessThanOrEqual(35);
    expect(body.latitude).toBeGreaterThanOrEqual(36.68);
    expect(body.latitude).toBeLessThanOrEqual(36.76);
    expect(body.longitude).toBeGreaterThanOrEqual(-4.48);
    expect(body.longitude).toBeLessThanOrEqual(-4.36);
    expect(body.categoryId).toBe(catId);
    expect('address' in body).toBe(false);
  });
});
