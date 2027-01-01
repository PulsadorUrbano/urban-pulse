import type {
  IncidentPriority,
  IncidentStatus,
} from '../../generated/prisma/enums.js';

export interface CursorCandidatos {
  score: number;
  childId: string;
  principalId: string;
}

export interface ConsultaCandidatos {
  limit: number;
  incidentId?: string;
  cursor?: CursorCandidatos;
}

export interface IncidenciaCandidata {
  id: string;
  title: string;
  status: IncidentStatus;
  priority: IncidentPriority;
  categoryId: string | null;
  latitude: number;
  longitude: number;
  createdAt: string;
}

/** Señales que justifican la sugerencia. Un valor nulo indica que falta el dato. */
export interface RazonesCandidato {
  sameUrbanAsset: boolean | null;
  sameCategory: boolean | null;
  distanceMeters: number;
  hoursApart: number;
  textSimilarity: number;
}

export interface CandidatoDuplicado {
  principal: IncidenciaCandidata;
  child: IncidenciaCandidata;
  score: number;
  reasons: RazonesCandidato;
}

export interface PaginaCandidatos {
  items: CandidatoDuplicado[];
  limit: number;
  nextCursor: string | null;
}
