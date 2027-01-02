import { expect, it } from 'vitest';

import type { IncidentMapBounds, IncidentMapCluster, IncidentMapPoint } from '../../types/incident-map';
import {
  clusterDensePoints,
  consolidateMapClusters,
  formatClusterCount,
  getClusterFocus,
  normalizeMapViewport,
  resolveClusterTier,
  resolveMapCategory,
} from '../../utils/incident-map';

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

it('consolida agrupaciones demasiado cercanas en pantalla conservando el total y el bbox combinado', () => {
  const nearA: IncidentMapCluster = {
    type: 'cluster', id: 'a', priority: 'low', latitude: 36.72, longitude: -4.42, count: 100,
    bbox: [-4.43, 36.71, -4.41, 36.73],
  };
  const nearB: IncidentMapCluster = {
    type: 'cluster', id: 'b', priority: 'high', latitude: 36.721, longitude: -4.419, count: 50,
    bbox: [-4.425, 36.715, -4.405, 36.735],
  };
  const farC: IncidentMapCluster = {
    type: 'cluster', id: 'c', latitude: 36.8, longitude: -4.3, count: 20,
    bbox: [-4.31, 36.79, -4.29, 36.81],
  };
  const project = (lat: number, lng: number) => ({ x: lng * 1000, y: lat * 1000 });
  const result = consolidateMapClusters([nearA, nearB, farC], project, 76);

  expect(result).toHaveLength(2);
  const merged = result.find((item) => item.id === 'a');
  expect(merged).toMatchObject({
    type: 'cluster',
    count: 150,
    priority: 'high',
    bbox: [-4.43, 36.71, -4.405, 36.735],
  });
});

it('agrupa pines solapados a nivel de calle priorizando la severidad dominante y separa co-ubicados en zoom máximo', () => {
  const base: Omit<IncidentMapPoint, 'id' | 'priority' | 'latitude' | 'longitude'> = {
    type: 'point', title: 'Incidencia', status: 'reported', categoryId: null, createdAt: '2026-11-30T10:00:00Z',
  };
  const p1: IncidentMapPoint = { ...base, id: 'p1', status: 'resolved', priority: 'high', latitude: 36.72, longitude: -4.42 };
  const p2: IncidentMapPoint = { ...base, id: 'p2', priority: 'low', latitude: 36.7201, longitude: -4.4201 };
  const pFar: IncidentMapPoint = { ...base, id: 'p3', priority: 'medium', latitude: 36.75, longitude: -4.45 };
  const project = (lat: number, lng: number) => ({ x: lng * 10000, y: lat * 10000 });

  const grouped = clusterDensePoints([p1, p2, pFar], project, 16, 42);
  expect(grouped).toHaveLength(2);
  expect(grouped.find((item) => item.type === 'point-group')).toMatchObject({
    type: 'point-group',
    count: 2,
    urgentCount: 1,
    dominantTone: 'high',
  });
  expect(grouped.find((item) => item.type === 'point' && item.id === 'p3')).toBeDefined();

  const spider = clusterDensePoints([p1, { ...p1, id: 'p-same' }], project, 19, 42);
  expect(spider).toHaveLength(2);
  expect(spider.every((item) => item.type === 'point')).toBe(true);
  expect(spider[0].latitude).not.toBe(spider[1].latitude);
});

it('formatea contadores altos de agrupación y calcula el tamaño por volumen', () => {
  expect(formatClusterCount(42)).toBe('42');
  expect(formatClusterCount(1250)).toBe('1,3k');
  expect(resolveClusterTier(10).className).toContain('up-cluster--sm');
  expect(resolveClusterTier(60).className).toContain('up-cluster--md');
  expect(resolveClusterTier(240).className).toContain('up-cluster--lg');
});
