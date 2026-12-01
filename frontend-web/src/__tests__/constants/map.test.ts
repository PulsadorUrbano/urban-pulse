import { afterEach, expect, it, vi } from 'vitest';

import { resolveMapTiles } from '../../constants/map';

afterEach(() => vi.unstubAllEnvs());

it('ofrece la capa y atribución de OpenStreetMap cuando no hay configuración', () => {
  vi.stubEnv('VITE_MAP_TILE_URL', '');
  vi.stubEnv('VITE_MAP_TILE_ATTRIBUTION', '');
  const tiles = resolveMapTiles();
  expect(tiles.url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  expect(tiles.attribution).toContain('https://www.openstreetmap.org/copyright');
});

it('permite cambiar proveedor y atribución sin cambiar el componente', () => {
  vi.stubEnv('VITE_MAP_TILE_URL', ' https://tiles.example.test/{z}/{x}/{y}.png ');
  vi.stubEnv('VITE_MAP_TILE_ATTRIBUTION', ' Proveedor de ejemplo ');
  expect(resolveMapTiles()).toEqual({
    url: 'https://tiles.example.test/{z}/{x}/{y}.png',
    attribution: 'Proveedor de ejemplo',
  });
});
