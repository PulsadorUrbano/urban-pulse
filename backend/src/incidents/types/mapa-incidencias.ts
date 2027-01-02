import type {
  IncidentPriority,
  IncidentStatus,
} from '../../generated/prisma/enums.js';
import type { FiltrosListadoIncidencias } from '../incident.js';

export type LimitesMapa = [number, number, number, number];

export interface ConsultaMapaIncidencias {
  bbox: LimitesMapa;
  zoom: number;
  limit: number;
  filtros: FiltrosListadoIncidencias;
  statuses?: IncidentStatus[];
  categoryIds?: string[];
  since?: string;
}

export interface PuntoMapaIncidencias {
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

export interface AgrupacionMapaIncidencias {
  type: 'cluster';
  id: string;
  latitude: number;
  longitude: number;
  count: number;
  priority: IncidentPriority;
  bbox: LimitesMapa;
}

export interface RespuestaMapaIncidencias {
  mode: 'points' | 'clusters';
  items: (PuntoMapaIncidencias | AgrupacionMapaIncidencias)[];
  limit: number;
  truncated: boolean;
}
