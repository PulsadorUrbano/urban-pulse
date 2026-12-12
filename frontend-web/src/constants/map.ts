export const INITIAL_MAP_CENTER: [number, number] = [36.7213, -4.4214];
export const INITIAL_MAP_ZOOM = 13;
export const MIN_MAP_ZOOM = 10;
export const MAX_MAP_ZOOM = 19;
export const MAP_POINTS_ZOOM = 16;

// Límites de la provincia de Málaga y su entorno para evitar bordes vacíos o vista de mapamundi.
export const MAP_MAX_BOUNDS: [[number, number], [number, number]] = [
  [35.95, -5.95],
  [37.65, -2.95],
];

export type MapBaseStyle = 'clean' | 'streets' | 'satellite';

export interface MapTileConfig {
  url: string;
  overlayUrl?: string;
  attribution: string;
  maxNativeZoom: number;
  overlayMaxNativeZoom?: number;
  applyDarkFilter: boolean;
  applyLightMute: boolean;
}

const ESRI_WORLD_STREET =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const OSM_STREETS = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ESRI_WORLD_IMAGERY =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_TRANSPORTATION_REF =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}';

const ESRI_ATTRIBUTION =
  '&copy; <a href="https://www.esri.com/">Esri</a> &middot; <a href="https://www.openstreetmap.org/copyright">OSM</a>';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export function hasCustomMapTiles(): boolean {
  return Boolean(import.meta.env.VITE_MAP_TILE_URL?.trim());
}

export function resolveMapTiles(isDarkMode = false, style: MapBaseStyle = 'clean'): MapTileConfig {
  const customUrl = import.meta.env.VITE_MAP_TILE_URL?.trim();
  const customAttribution = import.meta.env.VITE_MAP_TILE_ATTRIBUTION?.trim();

  if (customUrl) {
    return {
      url: customUrl,
      attribution: customAttribution || ESRI_ATTRIBUTION,
      maxNativeZoom: MAX_MAP_ZOOM,
      applyDarkFilter: true,
      applyLightMute: false,
    };
  }

  if (style === 'satellite') {
    return {
      url: ESRI_WORLD_IMAGERY,
      overlayUrl: ESRI_TRANSPORTATION_REF,
      attribution: customAttribution || ESRI_ATTRIBUTION,
      maxNativeZoom: MAX_MAP_ZOOM,
      overlayMaxNativeZoom: MAX_MAP_ZOOM,
      applyDarkFilter: false,
      applyLightMute: false,
    };
  }

  if (style === 'streets') {
    return {
      url: OSM_STREETS,
      attribution: customAttribution || OSM_ATTRIBUTION,
      maxNativeZoom: MAX_MAP_ZOOM,
      applyDarkFilter: true,
      applyLightMute: false,
    };
  }

  return {
    url: ESRI_WORLD_STREET,
    attribution: customAttribution || ESRI_ATTRIBUTION,
    maxNativeZoom: MAX_MAP_ZOOM,
    applyDarkFilter: true,
    applyLightMute: !isDarkMode,
  };
}
