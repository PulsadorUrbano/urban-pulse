import { afterEach, expect, it, vi } from 'vitest';

import { MAX_MAP_ZOOM, hasCustomMapTiles, resolveMapTiles } from '../../constants/map';

afterEach(() => vi.unstubAllEnvs());

it('ofrece mapa callejero limpio de Esri con detalle completo hasta zoom 19 sin API key', () => {
  vi.stubEnv('VITE_MAP_TILE_URL', '');
  vi.stubEnv('VITE_MAP_TILE_ATTRIBUTION', '');
  expect(hasCustomMapTiles()).toBe(false);
  const light = resolveMapTiles(false, 'clean');
  const dark = resolveMapTiles(true, 'clean');
  expect(light.url).toContain('World_Street_Map');
  expect(light.maxNativeZoom).toBe(MAX_MAP_ZOOM);
  expect(light.applyLightMute).toBe(true);
  expect(light.applyDarkFilter).toBe(true);
  expect(dark.url).toContain('World_Street_Map');
  expect(dark.maxNativeZoom).toBe(MAX_MAP_ZOOM);
  expect(dark.applyLightMute).toBe(false);
  expect(light.attribution).toContain('Esri');
  expect(light.attribution).toContain('https://www.openstreetmap.org/copyright');
});

it('ofrece modos callejero OpenStreetMap y satélite Esri con detalle completo hasta zoom 19', () => {
  vi.stubEnv('VITE_MAP_TILE_URL', '');
  vi.stubEnv('VITE_MAP_TILE_ATTRIBUTION', '');
  const streets = resolveMapTiles(false, 'streets');
  const satellite = resolveMapTiles(true, 'satellite');
  expect(streets.url).toContain('tile.openstreetmap.org');
  expect(streets.maxNativeZoom).toBe(MAX_MAP_ZOOM);
  expect(streets.applyDarkFilter).toBe(true);
  expect(satellite.url).toContain('World_Imagery');
  expect(satellite.overlayUrl).toContain('World_Transportation');
  expect(satellite.maxNativeZoom).toBe(MAX_MAP_ZOOM);
  expect(satellite.overlayMaxNativeZoom).toBe(MAX_MAP_ZOOM);
  expect(satellite.applyDarkFilter).toBe(false);
});

it('permite cambiar proveedor y atribución sin cambiar el componente', () => {
  vi.stubEnv('VITE_MAP_TILE_URL', ' https://tiles.example.test/{z}/{x}/{y}.png ');
  vi.stubEnv('VITE_MAP_TILE_ATTRIBUTION', ' Proveedor de ejemplo ');
  expect(hasCustomMapTiles()).toBe(true);
  expect(resolveMapTiles(false)).toMatchObject({
    url: 'https://tiles.example.test/{z}/{x}/{y}.png',
    attribution: 'Proveedor de ejemplo',
  });
  expect(resolveMapTiles(true)).toMatchObject({
    url: 'https://tiles.example.test/{z}/{x}/{y}.png',
    attribution: 'Proveedor de ejemplo',
  });
});
