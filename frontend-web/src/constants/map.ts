export const INITIAL_MAP_CENTER: [number, number] = [36.7213, -4.4214];
export const INITIAL_MAP_ZOOM = 13;
export const MAX_MAP_ZOOM = 19;
export const MAP_POINTS_ZOOM = 16;

export function resolveMapTiles() {
  return {
    url: import.meta.env.VITE_MAP_TILE_URL?.trim() || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: import.meta.env.VITE_MAP_TILE_ATTRIBUTION?.trim()
      || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  };
}
