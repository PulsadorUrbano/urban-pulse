import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { IncidentMapStatus } from '../../components/incident-map-status';
import type { IncidentMapResponse } from '../../types/incident-map';

const empty: IncidentMapResponse = { mode: 'points', items: [], limit: 500, truncated: false };
const defaults = { data: empty, loading: false, error: null, onRetry: vi.fn(), tileError: false, onRetryTiles: vi.fn() };

it('una consulta pendiente no se anuncia como resultado vacío', () => {
  const markup = renderToStaticMarkup(<IncidentMapStatus {...defaults} loading />);
  expect(markup).toContain('Cargando incidencias');
  expect(markup).not.toContain('No hay incidencias');
});

it('un rechazo ofrece reintento en lugar de presentar una zona vacía', () => {
  const markup = renderToStaticMarkup(<IncidentMapStatus {...defaults} error="Permisos insuficientes" />);
  expect(markup).toContain('role="alert"');
  expect(markup).toContain('Reintentar consulta');
  expect(markup).not.toContain('No hay incidencias');
});

it('un resultado truncado invita a acercar o filtrar y no se presenta como vacío ni total global', () => {
  const markup = renderToStaticMarkup(<IncidentMapStatus {...defaults} data={{ ...empty, truncated: true }} />);
  expect(markup).toContain('Acerca el mapa o aplica filtros');
  expect(markup).not.toContain('No hay incidencias');
});

it('solo anuncia vacío tras una respuesta completa y sin error', () => {
  expect(renderToStaticMarkup(<IncidentMapStatus {...defaults} />)).toContain('No hay incidencias');
  expect(renderToStaticMarkup(<IncidentMapStatus {...defaults} data={null} />)).not.toContain('No hay incidencias');
});
