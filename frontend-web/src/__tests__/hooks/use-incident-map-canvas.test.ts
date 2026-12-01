import type { DependencyList } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useIncidentMapCanvas } from '../../hooks/use-incident-map-canvas';
import type { IncidentMapCluster, IncidentMapPoint } from '../../types/incident-map';
import { createHookHarness } from './hook-harness';

const mocks = vi.hoisted(() => ({
  useState: vi.fn(), useMemo: vi.fn(), useEffect: vi.fn(), useRef: vi.fn(),
  map: vi.fn(), tileLayer: vi.fn(), layerGroup: vi.fn(), marker: vi.fn(), divIcon: vi.fn(), zoom: vi.fn(),
}));
vi.mock('react', () => ({ useState: mocks.useState, useEffect: mocks.useEffect, useRef: mocks.useRef }));
vi.mock('leaflet', () => ({
  map: mocks.map, tileLayer: mocks.tileLayer, layerGroup: mocks.layerGroup,
  marker: mocks.marker, divIcon: mocks.divIcon, control: { zoom: mocks.zoom },
}));

const point: IncidentMapPoint = {
  type: 'point', id: 'incidencia-1', title: '<b>Farola</b>', status: 'reported', priority: 'high', categoryId: null,
  latitude: 36.72, longitude: -4.42, createdAt: '2026-11-30T10:00:00.000Z',
};
const cluster: IncidentMapCluster = {
  type: 'cluster', id: 'grid:13:ejemplo', latitude: 36.72, longitude: -4.42, count: 5,
  bbox: [-4.43, 36.71, -4.41, 36.73],
};
const mapEvents = new Map<string, () => void>();
const tileEvents = new Map<string, () => void>();
const map = {
  setView: vi.fn().mockReturnThis(), fitBounds: vi.fn(), remove: vi.fn(), invalidateSize: vi.fn(),
  getZoom: () => 13, getCenter: () => ({ lat: 36.72, lng: -4.42 }),
  getBounds: () => ({ getWest: () => -4.5, getSouth: () => 36.6, getEast: () => -4.3, getNorth: () => 36.8 }),
  on: vi.fn((event: string, listener: () => void) => { mapEvents.set(event, listener); }),
  off: vi.fn(), whenReady: vi.fn((listener: () => void) => listener()),
};
const tiles = {
  on: vi.fn((event: string, listener: () => void) => { tileEvents.set(event, listener); }),
  off: vi.fn(), addTo: vi.fn().mockReturnThis(), redraw: vi.fn(),
};
const layer = { addTo: vi.fn().mockReturnThis(), remove: vi.fn(), clearLayers: vi.fn() };
const element = Object.assign(new EventTarget(), { setAttribute: vi.fn(), focus: vi.fn() });
const marker = { addTo: vi.fn().mockReturnThis(), getElement: () => element, on: vi.fn() };
const disconnect = vi.fn();
let harness: ReturnType<typeof createHookHarness>;
let refIndex = 0;

function render(
  items: readonly (IncidentMapPoint | IncidentMapCluster)[] = [point],
  onSelect = vi.fn(), onViewportChange = vi.fn(),
) {
  refIndex = 0;
  return harness.render(() => useIncidentMapCanvas(items, onSelect, onViewportChange));
}

function activateMarker() {
  const listener: () => void = marker.on.mock.calls.at(-1)?.[1];
  listener();
}

beforeEach(() => {
  vi.clearAllMocks();
  mapEvents.clear();
  tileEvents.clear();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.useRef.mockImplementation((initial: unknown) => {
    const index = refIndex++;
    return harness.useMemo(() => ({ current: index === 0 ? {} : initial }), []);
  });
  mocks.useMemo.mockImplementation((callback: () => unknown, dependencies: DependencyList) => (
    harness.useMemo(callback, dependencies)
  ));
  mocks.map.mockReturnValue(map);
  mocks.tileLayer.mockReturnValue(tiles);
  mocks.layerGroup.mockReturnValue(layer);
  mocks.marker.mockReturnValue(marker);
  mocks.divIcon.mockImplementation((options: unknown) => options);
  mocks.zoom.mockReturnValue({ addTo: vi.fn() });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect = disconnect; });
});
afterEach(() => { harness.unmount(); vi.unstubAllGlobals(); });

it('emite la zona inicial y los cambios de vista sin reconstruir el mapa', () => {
  const onViewportChange = vi.fn();
  render([point], vi.fn(), onViewportChange);
  expect(onViewportChange).toHaveBeenCalledWith({ bbox: [-4.5, 36.6, -4.3, 36.8], zoom: 13 }, {
    center: [36.72, -4.42], zoom: 13,
  });
  mapEvents.get('moveend')?.();
  expect(onViewportChange).toHaveBeenCalledTimes(2);
  render([cluster], vi.fn(), onViewportChange);
  expect(mocks.map).toHaveBeenCalledTimes(1);
});

it('una agrupación usa sus límites y nunca abre el detalle de su ID', () => {
  const onSelect = vi.fn();
  render([cluster], onSelect);
  activateMarker();
  expect(map.fitBounds).toHaveBeenCalledWith([[36.71, -4.43], [36.73, -4.41]], { padding: [32, 32], maxZoom: 19 });
  expect(onSelect).not.toHaveBeenCalled();
});

it('un grupo con límites coincidentes centra y alcanza zoom 16', () => {
  render([{ ...cluster, count: 1, bbox: [-4.42, 36.72, -4.42, 36.72] }]);
  activateMarker();
  expect(map.setView).toHaveBeenLastCalledWith([36.72, -4.42], 16);
});

it('el teclado selecciona el punto y el título no se inserta en el HTML del icono', () => {
  const onSelect = vi.fn();
  const result = render([point], onSelect);
  const event = new Event('keydown', { cancelable: true });
  Object.defineProperty(event, 'key', { value: 'Enter' });
  element.dispatchEvent(event);
  expect(onSelect).toHaveBeenCalledWith(point.id);
  expect(mocks.divIcon.mock.calls[0][0].html).not.toContain(point.title);
  result.focusMarker(point.id);
  expect(element.focus).toHaveBeenCalledTimes(1);
});

it('el reintento cartográfico redibuja teselas sin volver a consultar incidencias', () => {
  render();
  tileEvents.get('tileerror')?.();
  let result = render();
  expect(result.tileError).toBe(true);
  result.retryTiles();
  result = render();
  expect(result.tileError).toBe(false);
  expect(tiles.redraw).toHaveBeenCalledTimes(1);
});

it('retira marcadores anteriores, eventos, observador y mapa al desmontar', () => {
  const onSelect = vi.fn();
  render([point], onSelect);
  render([cluster], onSelect);
  expect(layer.clearLayers).toHaveBeenCalledTimes(1);
  harness.unmount();
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(map.off).toHaveBeenCalledWith('moveend', expect.any(Function));
  expect(tiles.off).toHaveBeenCalledTimes(1);
  expect(map.remove).toHaveBeenCalledTimes(1);
  const event = new Event('keydown');
  Object.defineProperty(event, 'key', { value: 'Enter' });
  element.dispatchEvent(event);
  expect(onSelect).not.toHaveBeenCalled();
});
