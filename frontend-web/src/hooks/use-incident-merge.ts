import { useEffect, useState } from 'react';

import { mergeIncidents } from '../services/incident-group.service';
import { fetchIncidentById, IncidentAccessError } from '../services/incident.service';
import type { IncidentDetail } from '../types/incident';
import type { DuplicateCandidate, MergeResult } from '../types/incident-group';
import { useGroupMutation } from './use-group-mutation';

interface IncidentMergeOptions {
  candidate: DuplicateCandidate;
  token: string;
  onMerged: (result: MergeResult) => void;
  onLogout: () => void;
}

// Carga los dos expedientes para compararlos y une la hija a la principal elegida.
export function useIncidentMerge({ candidate, token, onMerged, onLogout }: IncidentMergeOptions) {
  const firstId = candidate.principal.id;
  const secondId = candidate.child.id;
  const [principalId, setPrincipalId] = useState(firstId);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{
    attempt: number;
    incidents: IncidentDetail[];
    error: string | null;
    sessionExpired?: boolean;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([firstId, secondId].map((id) => fetchIncidentById(id, token, controller.signal)))
      .then((incidents) => { if (!controller.signal.aborted) setLoaded({ attempt, incidents, error: null }); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded({
          attempt,
          incidents: [],
          error: error instanceof Error ? error.message : 'No se pudieron cargar las incidencias.',
          sessionExpired: error instanceof IncidentAccessError && error.status === 401,
        });
      });
    return () => controller.abort();
  }, [firstId, secondId, token, attempt]);
  const sessionExpired = loaded?.sessionExpired ?? false;
  useEffect(() => { if (sessionExpired) onLogout(); }, [sessionExpired, onLogout]);

  const current = loaded?.attempt === attempt ? loaded : null;
  const incidents = current?.incidents ?? [];
  const principal = incidents.find(({ id }) => id === principalId);
  const child = incidents.find(({ id }) => id !== principalId);

  const mutation = useGroupMutation(async (reason) => {
    if (principal?.version === undefined || child?.version === undefined) {
      throw new Error('Faltan datos de las incidencias. Recárgalas antes de unir.');
    }
    return mergeIncidents(principal.id, {
      childId: child.id,
      expectedVersion: principal.version,
      expectedChildVersion: child.version,
      reason,
    }, token);
  }, onMerged, onLogout);

  return {
    ...mutation,
    incidents,
    principal,
    child,
    setPrincipalId: (id: string) => { setPrincipalId(id); mutation.clearError(); },
    loading: !current,
    loadError: current?.error ?? null,
    canSubmit: mutation.canSubmit && Boolean(principal && child),
    reload: () => { mutation.clearError(); setAttempt((value) => value + 1); },
  };
}
