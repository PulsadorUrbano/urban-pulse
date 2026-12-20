import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { IndicadoresAuditoriaVista } from '../../components/indicadores-auditoria';
import { esIndicadoresAuditoria } from '../../services/validacion-auditoria';
import { INDICADORES } from '../fixtures/auditoria';

it('representa total, cinco acciones y períodos con cero con tabla accesible', () => {
  const html = renderToStaticMarkup(<IndicadoresAuditoriaVista recurso={{ clave: 'actual', datos: INDICADORES }}
    granularidad="day" alCambiar={vi.fn()} alReintentar={vi.fn()} />);
  expect(html).toContain('<table'); expect(html).toContain('Total de operaciones');
  expect(html).toContain('Incorporación de imágenes'); expect(html).toContain('Cambio de prioridad');
  expect(html).toContain('No hay operaciones registradas'); expect(html).toContain('2026-12-15T00:00:00.000Z');
});
it('no presenta indisponibilidad como indicadores cero', () => {
  const html = renderToStaticMarkup(<IndicadoresAuditoriaVista recurso={{ clave: 'actual', error: new Error('Servicio no disponible') }}
    granularidad="day" alCambiar={vi.fn()} alReintentar={vi.fn()} />);
  expect(html).toContain('Servicio no disponible'); expect(html).not.toContain('Total de operaciones');
});
it('valida cinco acciones, sumas coherentes e intervalos UTC recortados', () => {
  expect(esIndicadoresAuditoria(INDICADORES)).toBe(true);
  expect(esIndicadoresAuditoria({ ...INDICADORES, total: 1 })).toBe(false);
  expect(esIndicadoresAuditoria({ ...INDICADORES, byAction: [] })).toBe(false);
  expect(esIndicadoresAuditoria({ ...INDICADORES, series: [{ ...INDICADORES.series[0], end: '2026-12-16T00:00:00.000Z' }] })).toBe(false);
  expect(esIndicadoresAuditoria({ ...INDICADORES, granularity: 'week' })).toBe(true);
  expect(esIndicadoresAuditoria({ ...INDICADORES, granularity: 'month' })).toBe(true);
});
