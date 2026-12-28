import { expect, it } from 'vitest';
import { filtrosIniciales, validarFiltros, type BorradorAuditoria } from '../../utils/filtros-auditoria';

const base: BorradorAuditoria = {
  incidentId: '', actorType: '', actorId: '', action: '', from: '2026-01-01', to: '2026-12-31',
};
it('inicia con 30 días UTC incluso cuando la fecha local es otra', () => {
  expect(filtrosIniciales(new Date('2026-12-14T00:01:00Z'))).toMatchObject({ from: '2026-11-15', to: '2026-12-14' });
});
it('omite opcionales y admite 366 días inclusive en año bisiesto', () => {
  const resultado = validarFiltros({ ...base, from: '2024-01-01', to: '2024-12-31' });
  expect(resultado.filtros).toEqual({ from: '2024-01-01', to: '2024-12-31' });
  expect(validarFiltros({ ...base, from: '2024-01-01', to: '2025-01-01' }).errores.to).toBeTruthy();
});
it.each(['2026-02-29', '2026-04-31', '0000-01-01', '2026-1-01', ''])('rechaza fecha imposible %s', (from) => {
  expect(validarFiltros({ ...base, from }).errores.from).toBeTruthy();
});
it('rechaza actor sin tipo o incompatible y normaliza UUID', () => {
  expect(validarFiltros({ ...base, actorId: 'backend.priority' }).errores.actorId).toBeTruthy();
  expect(validarFiltros({ ...base, actorType: 'user', actorId: 'backend.priority' }).errores.actorId).toBeTruthy();
  expect(validarFiltros({ ...base, actorType: 'service', actorId: 'otro' }).errores.actorId).toBeTruthy();
  expect(validarFiltros({ ...base, incidentId: 'ABCDEF00-0000-4000-8000-000000000001' }).filtros?.incidentId)
    .toBe('abcdef00-0000-4000-8000-000000000001');
});
