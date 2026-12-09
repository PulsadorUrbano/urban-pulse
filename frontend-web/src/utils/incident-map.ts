import { MAP_POINTS_ZOOM, MAX_MAP_ZOOM } from '../constants/map';
import type { IncidentCategory, IncidentPriority, IncidentStatus } from '../types/incident';
import type {
  IncidentMapBounds, IncidentMapCluster, IncidentMapPoint, IncidentMapViewport,
} from '../types/incident-map';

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

export function formatClusterCount(count: number): string {
  if (count >= 1000) {
    const formatted = (count / 1000).toFixed(count >= 10000 ? 0 : 1).replace('.', ',');
    return `${formatted}k`;
  }
  return String(count);
}

export function resolveClusterTier(count: number): { className: string; size: number } {
  if (count >= 150) return { className: 'up-cluster up-cluster--lg', size: 42 };
  if (count >= 30) return { className: 'up-cluster up-cluster--md', size: 36 };
  return { className: 'up-cluster up-cluster--sm', size: 30 };
}

interface ScreenPoint {
  x: number;
  y: number;
}

export type PointGroupTone = 'high' | 'medium' | 'low' | 'resolved';

export interface IncidentPointGroup {
  type: 'point-group';
  id: string;
  count: number;
  latitude: number;
  longitude: number;
  bbox: IncidentMapBounds;
  urgentCount: number;
  mediumCount: number;
  resolvedCount: number;
  dominantTone: PointGroupTone;
}

export type RenderableMapItem = IncidentMapPoint | IncidentMapCluster | IncidentPointGroup;

// Agrupa visualmente clusters demasiado cercanos en píxeles para evitar solapamiento en el mapa.
export function consolidateMapClusters(
  items: readonly (IncidentMapPoint | IncidentMapCluster)[],
  project: (latitude: number, longitude: number) => ScreenPoint,
  minDistancePx = 84,
): readonly (IncidentMapPoint | IncidentMapCluster)[] {
  const clusters: IncidentMapCluster[] = [];
  const points: IncidentMapPoint[] = [];

  for (const item of items) {
    if (item.type === 'cluster') clusters.push(item);
    else points.push(item);
  }

  if (clusters.length <= 1) return items;

  const sorted = [...clusters].sort((a, b) => b.count - a.count);
  const groups: {
    id: string;
    count: number;
    latSum: number;
    lngSum: number;
    bbox: IncidentMapBounds;
    screen: ScreenPoint;
  }[] = [];
  const minDistSq = minDistancePx * minDistancePx;

  for (const cluster of sorted) {
    const pt = project(cluster.latitude, cluster.longitude);
    const target = groups.find((group) => {
      const dx = group.screen.x - pt.x;
      const dy = group.screen.y - pt.y;
      return dx * dx + dy * dy < minDistSq;
    });

    if (target) {
      const nextCount = target.count + cluster.count;
      target.latSum += cluster.latitude * cluster.count;
      target.lngSum += cluster.longitude * cluster.count;
      target.count = nextCount;
      target.bbox = [
        Math.min(target.bbox[0], cluster.bbox[0]),
        Math.min(target.bbox[1], cluster.bbox[1]),
        Math.max(target.bbox[2], cluster.bbox[2]),
        Math.max(target.bbox[3], cluster.bbox[3]),
      ];
      target.screen = project(target.latSum / nextCount, target.lngSum / nextCount);
    } else {
      groups.push({
        id: cluster.id,
        count: cluster.count,
        latSum: cluster.latitude * cluster.count,
        lngSum: cluster.longitude * cluster.count,
        bbox: [...cluster.bbox],
        screen: pt,
      });
    }
  }

  const mergedClusters: IncidentMapCluster[] = groups.map((group) => ({
    type: 'cluster',
    id: group.id,
    count: group.count,
    latitude: group.latSum / group.count,
    longitude: group.lngSum / group.count,
    bbox: group.bbox,
  }));

  return [...points, ...mergedClusters];
}

function priorityRank(status: IncidentStatus, priority: IncidentPriority): number {
  if (status === 'resolved') return 1;
  if (status === 'closed' || status === 'rejected') return 0;
  if (priority === 'high') return 4;
  if (priority === 'medium') return 3;
  return 2;
}

function resolveGroupTone(urgentCount: number, mediumCount: number, resolvedCount: number, total: number): PointGroupTone {
  if (urgentCount > 0) return 'high';
  if (mediumCount > 0) return 'medium';
  if (resolvedCount === total) return 'resolved';
  return 'low';
}

// Evita la saturación de decenas de pines solapados a nivel de calle: agrupa los que estén
// demasiado cerca en pantalla conservando la severidad dominante y, a zoom máximo, separa
// ligeramente los que compartan exactamente la misma esquina para que todos sean clicables.
export function clusterDensePoints(
  items: readonly (IncidentMapPoint | IncidentMapCluster)[],
  project: (latitude: number, longitude: number) => ScreenPoint,
  zoom: number,
  minDistancePx = 42,
): readonly RenderableMapItem[] {
  const clusters: IncidentMapCluster[] = [];
  const points: IncidentMapPoint[] = [];

  for (const item of items) {
    if (item.type === 'cluster') clusters.push(item);
    else points.push(item);
  }

  if (points.length <= 1) return items;

  // En zoom máximo (19), si hay pines exactamente encima uno de otro, los abrimos en abanico radial.
  if (zoom >= MAX_MAP_ZOOM) {
    const placed: { point: IncidentMapPoint; screen: ScreenPoint }[] = [];
    const output: IncidentMapPoint[] = [];
    const exactSq = 14 * 14;

    for (const point of points) {
      const screen = project(point.latitude, point.longitude);
      const siblings = placed.filter((entry) => {
        const dx = entry.screen.x - screen.x;
        const dy = entry.screen.y - screen.y;
        return dx * dx + dy * dy < exactSq;
      }).length;

      if (siblings === 0) {
        output.push(point);
      } else {
        const angle = (siblings * 2.399963) % (Math.PI * 2);
        const offsetDeg = 0.000045 * (1 + Math.floor(siblings / 6) * 0.45);
        output.push({
          ...point,
          latitude: point.latitude + Math.sin(angle) * offsetDeg,
          longitude: point.longitude + Math.cos(angle) * offsetDeg,
        });
      }
      placed.push({ point, screen });
    }
    return [...clusters, ...output];
  }

  // Ordenamos por prioridad para que los centroides y representantes privilegien incidencias urgentes.
  const sorted = [...points].sort(
    (a, b) => priorityRank(b.status, b.priority) - priorityRank(a.status, a.priority),
  );
  const groups: {
    points: IncidentMapPoint[];
    latSum: number;
    lngSum: number;
    bbox: IncidentMapBounds;
    screen: ScreenPoint;
  }[] = [];
  const minDistSq = minDistancePx * minDistancePx;

  for (const point of sorted) {
    const pt = project(point.latitude, point.longitude);
    const target = groups.find((group) => {
      const dx = group.screen.x - pt.x;
      const dy = group.screen.y - pt.y;
      return dx * dx + dy * dy < minDistSq;
    });

    if (target) {
      target.points.push(point);
      target.latSum += point.latitude;
      target.lngSum += point.longitude;
      target.bbox = [
        Math.min(target.bbox[0], point.longitude),
        Math.min(target.bbox[1], point.latitude),
        Math.max(target.bbox[2], point.longitude),
        Math.max(target.bbox[3], point.latitude),
      ];
      const len = target.points.length;
      target.screen = project(target.latSum / len, target.lngSum / len);
    } else {
      groups.push({
        points: [point],
        latSum: point.latitude,
        lngSum: point.longitude,
        bbox: [point.longitude, point.latitude, point.longitude, point.latitude],
        screen: pt,
      });
    }
  }

  const resolvedPoints: RenderableMapItem[] = groups.map((group) => {
    if (group.points.length === 1) return group.points[0];
    const total = group.points.length;
    let urgentCount = 0;
    let mediumCount = 0;
    let resolvedCount = 0;

    for (const pt of group.points) {
      if (pt.status === 'resolved') resolvedCount += 1;
      else if (pt.status !== 'closed' && pt.status !== 'rejected') {
        if (pt.priority === 'high') urgentCount += 1;
        else if (pt.priority === 'medium') mediumCount += 1;
      }
    }

    return {
      type: 'point-group',
      id: `pg:${group.points[0].id}:${total}`,
      count: total,
      latitude: group.latSum / total,
      longitude: group.lngSum / total,
      bbox: group.bbox,
      urgentCount,
      mediumCount,
      resolvedCount,
      dominantTone: resolveGroupTone(urgentCount, mediumCount, resolvedCount, total),
    };
  });

  return [...clusters, ...resolvedPoints];
}
