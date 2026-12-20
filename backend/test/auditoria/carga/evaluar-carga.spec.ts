import { describe, expect, it } from 'vitest';
import {
  evaluarCarga,
  RUTAS_CARGA,
  type EntradaCarga,
} from '../../../scripts/auditoria/evaluar-carga.mjs';

function completa(): EntradaCarga {
  return {
    humo: false,
    programadas: 600,
    muestras: Array.from({ length: 600 }, () => ({
      confirmada: true,
      confirmadaEnVentana: true,
      disponibilidadMs: 1000,
      erroresSondeo: 0,
    })),
    rutas: Object.fromEntries(
      RUTAS_CARGA.map((nombre) => [
        nombre,
        { p95: 100, peticiones: 20, errores: 0 },
      ]),
    ),
    pendientes: 0,
    integridad: true,
    recursosEstables: true,
    lecturasCompletas: true,
  };
}
describe('dictamen de carga de auditoría', () => {
  it('solo acredita la carga completa y respeta el límite estricto de cinco segundos', () => {
    const entrada = completa();
    entrada.muestras.slice(0, 30).forEach((m) => {
      m.disponibilidadMs = 5000;
    });
    expect(evaluarCarga(entrada).dictamen).toBe('CUMPLIDO');
    entrada.muestras[30].disponibilidadMs = 5000;
    expect(evaluarCarga(entrada).dictamen).toBe('INCUMPLIDO');
  });
  it('un evento nunca observado permanece en el denominador y bloquea el éxito', () => {
    const entrada = completa();
    entrada.muestras[0].disponibilidadMs = null;
    expect(evaluarCarga(entrada).dictamen).toBe('INCUMPLIDO');
    expect(evaluarCarga(entrada).proporcionAntesDe5s).toBe(599 / 600);
  });
  it('no esconde una ruta lenta en el agregado ni acepta p95 igual a 500 ms', () => {
    const entrada = completa();
    entrada.rutas.detalle.p95 = 500;
    expect(evaluarCarga(entrada).dictamen).toBe('INCUMPLIDO');
  });
  it.each([
    'error',
    'descartada',
    'fueraVentana',
    'sondeo',
    'ruta',
    'recurso',
    'pendiente',
    'integridad',
    'lecturas',
    'sinRuta',
  ])('no acredita un recorrido con %s', (fallo) => {
    const entrada = completa();
    if (fallo === 'error') entrada.muestras[0] = { error: 'HTTP_503' };
    if (fallo === 'descartada') entrada.muestras[0] = { descartada: true };
    if (fallo === 'fueraVentana')
      entrada.muestras[0].confirmadaEnVentana = false;
    if (fallo === 'sondeo') entrada.muestras[0].erroresSondeo = 1;
    if (fallo === 'ruta') entrada.rutas.global.errores = 1;
    if (fallo === 'recurso') entrada.recursosEstables = false;
    if (fallo === 'pendiente') entrada.pendientes = 1;
    if (fallo === 'integridad') entrada.integridad = false;
    if (fallo === 'lecturas') entrada.lecturasCompletas = false;
    if (fallo === 'sinRuta') delete entrada.rutas.cursor;
    expect(evaluarCarga(entrada).dictamen).not.toBe('CUMPLIDO');
  });
  it('un recorrido corto solo acredita humo', () => {
    expect(evaluarCarga({ ...completa(), humo: true }).dictamen).toBe(
      'HUMO_NO_ACREDITA',
    );
  });
  it('el humo con errores también falla', () => {
    const entrada = completa();
    entrada.humo = true;
    entrada.rutas.cursor.errores = 1;
    expect(evaluarCarga(entrada).dictamen).toBe('INCOMPLETO');
  });
});
