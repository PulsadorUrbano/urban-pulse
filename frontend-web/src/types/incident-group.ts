// Contrato de la agrupación de incidencias, alineado con backend/src/incidents/types/agrupacion.ts
// y backend/src/incidents/types/candidatos-duplicados.ts.
import type { IncidentPriority, IncidentStatus, UrbanContextSummary } from './incident';

export interface CandidateIncident {
  id: string;
  title: string;
  status: IncidentStatus;
  priority: IncidentPriority;
  createdAt: string;
}

// Señales de la sugerencia. Un valor nulo indica que falta el dato en alguna de las dos.
export interface CandidateReasons {
  sameUrbanAsset: boolean | null;
  sameCategory: boolean | null;
  distanceMeters: number;
  hoursApart: number;
  textSimilarity: number;
}

export interface DuplicateCandidate {
  principal: CandidateIncident;
  child: CandidateIncident;
  reasons: CandidateReasons;
}

export interface GroupedIncident extends CandidateIncident {
  version: number;
}

export interface ChildIncident extends GroupedIncident {
  urbanContext: UrbanContextSummary | null;
}

export interface MergeResult {
  principal: GroupedIncident;
  child: GroupedIncident;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

// Las versiones son las que vio quien decide: si cambian, el backend rechaza la operación.
export interface MergeInput {
  childId: string;
  expectedVersion: number;
  expectedChildVersion: number;
  reason: string;
}

export interface SplitInput {
  expectedChildVersion: number;
  reason: string;
}
