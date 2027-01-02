import type { IncidentPageFilters, IncidentPriority, IncidentStatus } from './incident';

// Orden del backend: longitud mínima, latitud mínima, longitud máxima, latitud máxima.
export type IncidentMapBounds = readonly [number, number, number, number];

export type IncidentMapFilters = Pick<IncidentPageFilters, 'status' | 'priority' | 'categoryId' | 'from' | 'to'>;

export interface IncidentMapQuery {
  bbox: IncidentMapBounds;
  zoom: number;
  limit?: number;
  filters?: IncidentMapFilters;
}

export type IncidentMapViewport = Pick<IncidentMapQuery, 'bbox' | 'zoom'>;

export interface IncidentMapViewState {
  center: readonly [number, number];
  zoom: number;
}

export interface IncidentMapPoint {
  type: 'point';
  id: string;
  title: string;
  status: IncidentStatus;
  priority: IncidentPriority;
  categoryId: string | null;
  latitude: number;
  longitude: number;
  createdAt: string;
}

export interface IncidentMapCluster {
  type: 'cluster';
  id: string;
  latitude: number;
  longitude: number;
  count: number;
  priority?: IncidentPriority;
  bbox: IncidentMapBounds;
}

interface IncidentMapResponseBase {
  limit: number;
  truncated: boolean;
}

export type IncidentMapResponse = IncidentMapResponseBase & (
  | { mode: 'points'; items: IncidentMapPoint[] }
  | { mode: 'clusters'; items: IncidentMapCluster[] }
);
