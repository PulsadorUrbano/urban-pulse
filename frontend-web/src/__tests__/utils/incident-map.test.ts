import { expect, it } from 'vitest';

import type { IncidentMapBounds, IncidentMapCluster } from '../../types/incident-map';
import { getClusterFocus, normalizeMapViewport, resolveMapCategory } from '../../utils/incident-map';

const cluster: IncidentMapCluster = {
  type: 'cluster', id: 'grid:13:ejemplo', latitude: 36.72, longitude: -4.42, count: 12,
  bbox: [-4.43, 36.71, -4.41, 36.73],
};

it('mantiene el orden longitud/latitud y admite ceros en la ventana', () => {
  expect(normalizeMapViewport([0, 0, 1, 1], 16.5)).toEqual({ bbox: [0, 0, 1, 1], zoom: 16.5 });
});

it('recorta los bordes visibles al rango admitido sin enviar copias del mundo', () => {
  expect(normalizeMapViewport([-200, -100, 200, 100], 0)).toEqual({ bbox: [-180, -90, 180, 90], zoom: 0 });
  expect(normalizeMapViewport([170, 30, 190, 40], 23)).toEqual({ bbox: [170, 30, 180, 40], zoom: 22 });
});

it.each(([
  [180, 30, 190, 40], [-200, 30, -180, 40], [0, 0, 0, 1], [1, 0, 0, 1],
  [0, 1, 1, 0], [NaN, 0, 1, 1], [0, 0, Infinity, 1],
] satisfies IncidentMapBounds[]).map((bbox) => ({ bbox })))('no emite una ventana vacía, invertida o no finita: %j', ({ bbox }) => {
  expect(normalizeMapViewport(bbox, 13)).toBeNull();
});

it('rechaza zoom no finito', () => {
  expect(normalizeMapViewport([-4.5, 36.6, -4.3, 36.8], NaN)).toBeNull();
});

it('acerca una agrupación usando sus límites en el orden de Leaflet', () => {
  expect(getClusterFocus(cluster, 13)).toEqual({
    type: 'bounds', bounds: [[36.71, -4.43], [36.73, -4.41]],
  });
});

it('permite usar fitBounds para una agrupación alineada en una sola dimensión', () => {
  expect(getClusterFocus({ ...cluster, bbox: [-4.42, 36.71, -4.42, 36.73] }, 13).type).toBe('bounds');
});

it('un grupo de un miembro o coordenadas coincidentes alcanza el zoom de puntos', () => {
  expect(getClusterFocus({ ...cluster, count: 1, bbox: [-4.42, 36.72, -4.42, 36.72] }, 13)).toEqual({
    type: 'point', center: [36.72, -4.42], zoom: 16,
  });
});

it('el acercamiento de un grupo coincidente no supera el zoom cartográfico máximo', () => {
  expect(getClusterFocus({ ...cluster, bbox: [-4.42, 36.72, -4.42, 36.72] }, 19)).toMatchObject({ zoom: 19 });
});

it('distingue una categoría nula de un nombre todavía no disponible', () => {
  expect(resolveMapCategory(null, [])).toBeNull();
  expect(resolveMapCategory('cat-1', [])).toBe('Categoría no disponible');
  expect(resolveMapCategory('cat-1', [{ id: 'cat-1', name: 'Alumbrado', createdAt: '2026-11-30' }]))
    .toBe('Alumbrado');
});
