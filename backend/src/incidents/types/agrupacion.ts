import type {
  IncidentPriority,
  IncidentStatus,
} from '../../generated/prisma/enums.js';

export interface UnirIncidenciasInput {
  childId: string;
  expectedVersion: number;
  expectedChildVersion: number;
  reason: string;
}

export interface SepararIncidenciaInput {
  expectedChildVersion: number;
  reason: string;
}

export interface ConsultaHijas {
  limit: number;
  cursor?: string;
}

/** Resumen municipal: no incluye ciudadano, descripción ni fotos. */
export interface IncidenciaAgrupada {
  id: string;
  title: string;
  status: IncidentStatus;
  priority: IncidentPriority;
  categoryId: string | null;
  principalId: string | null;
  createdAt: string;
  version: number;
}

export interface ResultadoAgrupacion {
  principal: IncidenciaAgrupada;
  child: IncidenciaAgrupada;
}

export interface PaginaHijas {
  items: IncidenciaAgrupada[];
  limit: number;
  nextCursor: string | null;
}
