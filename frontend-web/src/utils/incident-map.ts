import { MAP_POINTS_ZOOM, MAX_MAP_ZOOM } from '../constants/map';
import type { IncidentCategory } from '../types/incident';
import type { IncidentMapBounds, IncidentMapCluster, IncidentMapViewport } from '../types/incident-map';

export function normalizeMapViewport(bbox: IncidentMapBounds, zoom: number): IncidentMapViewport | null {
  if (!bbox.every(Number.isFinite) || !Number.isFinite(zoom)) return null;
  const [west, south, east, north] = bbox;
  const clipped: IncidentMapBounds = [
    Math.max(-180, west), Math.max(-90, south), Math.min(180, east), Math.min(90, north),
  ];
  if (clipped[0] >= clipped[2] || clipped[1] >= clipped[3]) return null;
  return { bbox: clipped, zoom: Math.max(0, Math.min(22, zoom)) };
}

type ClusterFocus =
  | { type: 'bounds'; bounds: [[number, number], [number, number]] }
  | { type: 'point'; center: [number, number]; zoom: number };

export function getClusterFocus(cluster: IncidentMapCluster, zoom: number): ClusterFocus {
  const [west, south, east, north] = cluster.bbox;
  if (west === east && south === north) {
    return {
      type: 'point', center: [cluster.latitude, cluster.longitude],
      zoom: Math.min(MAX_MAP_ZOOM, Math.max(MAP_POINTS_ZOOM, zoom + 1)),
    };
  }
  return { type: 'bounds', bounds: [[south, west], [north, east]] };
}

export function resolveMapCategory(categoryId: string | null, categories: readonly IncidentCategory[]): string | null {
  return categoryId === null ? null : categories.find(({ id }) => id === categoryId)?.name ?? 'Categoría no disponible';
}
