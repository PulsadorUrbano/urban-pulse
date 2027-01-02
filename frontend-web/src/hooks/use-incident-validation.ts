import { useCallback, useEffect, useRef, useState } from 'react';

import {
  changeIncidentPriority,
  changeIncidentStatus,
  fetchIncidentById,
  IncidentAccessError,
} from '../services/incident.service';
import type {
  IncidentDetail,
  IncidentPriority,
  RejectReason,
  ValidationDecision,
} from '../types/incident';

// La vista exige una justificación mínima para la trazabilidad; el backend solo exige que no esté vacía.
export const MIN_JUSTIFICATION_LENGTH = 10;
const IMAGE_REFRESH_COOLDOWN_MS = 60_000;

export type ValidationOutcome = 'validated' | 'rejected';

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

// Carga una incidencia del backend y aplica la decisión del operador:
// validar (PATCH status + PATCH priority) o descartar (PATCH status con motivo).
export function useIncidentValidation(incidentId: string | null, token: string | null) {
  // Resultado de la última carga, etiquetado con la petición que lo produjo: así "cargando"
  // se deriva sin actualizar estado de forma síncrona dentro del efecto.
  const [reloadKey, setReloadKey] = useState(0);
  const lastImageRefresh = useRef<{ key: string; at: number } | null>(null);
  const requestKey = incidentId && token ? JSON.stringify([incidentId, token, reloadKey]) : null;
  const [loaded, setLoaded] = useState<{
    key: string;
    incident: IncidentDetail | null;
    error: string | null;
    accessStatus?: 401 | 403;
  } | null>(null);

  const [decision, setDecision] = useState<ValidationDecision | null>(null);
  const [selectedPriority, setSelectedPriority] = useState<IncidentPriority>('medium');
  const [rejectReason, setRejectReason] = useState<RejectReason | null>(null);
  const [justification, setJustification] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [mutationAccess, setMutationAccess] = useState<401 | 403 | null>(null);
  const [requiresReload, setRequiresReload] = useState(false);
  const mutationLock = useRef(false);
  const activeMutation = useRef(true);
  useEffect(() => { activeMutation.current = true; return () => { activeMutation.current = false; }; }, []);
  const [outcome, setOutcome] = useState<ValidationOutcome | null>(null);

  useEffect(() => {
    if (!incidentId || !requestKey || !token) return;
    let active = true;
    const controller = new AbortController();
    fetchIncidentById(incidentId, token, controller.signal)
      .then((incidentDetail) => {
        if (active) setLoaded({ key: requestKey, incident: incidentDetail, error: null });
      })
      .catch((error: unknown) => {
        if (active) {
          setLoaded({ key: requestKey, incident: null, error: messageOf(error, 'No se pudo cargar la incidencia.'), accessStatus: error instanceof IncidentAccessError ? error.status : undefined });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [incidentId, requestKey, token]);

  const isCurrent = requestKey !== null && loaded?.key === requestKey;
  const incident = isCurrent ? loaded.incident : null;
  const loadError = !token && incidentId
    ? 'Inicia sesión con el backend para consultar la incidencia.'
    : isCurrent ? loaded.error : null;
  const loading = Boolean(token && requestKey && !isCurrent);

  // Aplica la respuesta de un PATCH. Conserva el grupo y el contexto, que solo llegan con el detalle.
  const setIncident = useCallback(
    (updated: IncidentDetail) => {
      if (!requestKey) return;
      setLoaded((previous) => ({
        key: requestKey,
        incident: previous?.key === requestKey && previous.incident?.id === updated.id
          ? { ...previous.incident, ...updated } : updated,
        error: null,
      }));
    },
    [requestKey],
  );

  const handleDecisionSelect = useCallback((action: ValidationDecision) => {
    if (requiresReload || mutationLock.current || (incident?.status === 'validated' && action !== 'validate')) return;
    setDecision(action);
    if (incident?.status === 'validated') setSelectedPriority(incident.priority);
    setSubmitError(null);
  }, [incident, requiresReload]);

  const handleSubmit = useCallback(async () => {
    if (!incident || !decision || requiresReload || mutationLock.current
      || (incident.status !== 'reported' && !(incident.status === 'validated' && decision === 'validate'))) return;
    const cause = justification.trim();

    if (cause.length < MIN_JUSTIFICATION_LENGTH) {
      setSubmitError(
        `La justificación técnica es obligatoria (mín. ${MIN_JUSTIFICATION_LENGTH} caracteres) para trazabilidad.`,
      );
      return;
    }
    if (decision === 'reject' && !rejectReason) {
      setSubmitError('Debe seleccionar un motivo de descarte.');
      return;
    }
    if (!token) {
      setSubmitError('La sesión actual es simulada. Cierra sesión e inicia sesión con el backend para resolver incidencias.');
      return;
    }

    mutationLock.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      if (decision === 'reject') {
        const rejected = await changeIncidentStatus(incident.id, {
          status: 'rejected',
          cause: `${rejectReason}: ${cause}`,
        }, token);
        if (!activeMutation.current) return;
        if (rejected.id !== incident.id || rejected.status !== 'rejected') throw new Error('Respuesta de estado inesperada.');
        setIncident(rejected);
        setOutcome('rejected');
        return;
      }

      // Si un intento anterior ya validó la incidencia, solo falta la prioridad.
      let current = incident;
      if (current.status === 'reported') {
        current = await changeIncidentStatus(current.id, { status: 'validated', cause }, token);
        if (!activeMutation.current) return;
        if (current.id !== incident.id || current.status !== 'validated') throw new Error('Respuesta de estado inesperada.');
        setIncident(current);
      }
      try {
        const prioritized = await changeIncidentPriority(current.id, {
          priority: selectedPriority,
          cause,
        }, token);
        if (!activeMutation.current) return;
        if (prioritized.id !== incident.id || prioritized.priority !== selectedPriority) throw new Error('Respuesta de prioridad inesperada.');
        setIncident(prioritized);
        setOutcome('validated');
        setDecision(null);
        setJustification('');
      } catch (priorityError) {
        if (!activeMutation.current) return;
        if (priorityError instanceof IncidentAccessError) setMutationAccess(priorityError.status);
        setRequiresReload(true);
        setSubmitError(
          `La incidencia está validada, pero no se pudo confirmar la prioridad: ${messageOf(priorityError, 'error desconocido')}. Recarga para comprobar la prioridad antes de reintentar.`,
        );
      }
    } catch (statusError) {
      if (!activeMutation.current) return;
      if (statusError instanceof IncidentAccessError) setMutationAccess(statusError.status);
      setRequiresReload(true);
      setSubmitError(messageOf(statusError, 'No se pudo registrar la resolución.'));
    } finally {
      mutationLock.current = false;
      if (activeMutation.current) setSubmitting(false);
    }
  }, [decision, incident, justification, rejectReason, selectedPriority, setIncident, token, requiresReload]);

  // Vuelve a cargar la incidencia y limpia el formulario.
  const reset = useCallback(() => {
    if (mutationLock.current) return;
    lastImageRefresh.current = null;
    setRequiresReload(false);
    setMutationAccess(null);
    setDecision(null);
    setRejectReason(null);
    setJustification('');
    setSubmitError(null);
    setOutcome(null);
    setReloadKey((key) => key + 1);
  }, []);

  const refreshImages = useCallback(() => {
    if (!incidentId || !token || mutationLock.current) return;
    const key = `${incidentId}#${token}`;
    const now = Date.now();
    if (lastImageRefresh.current?.key === key && now - lastImageRefresh.current.at < IMAGE_REFRESH_COOLDOWN_MS) return;
    lastImageRefresh.current = { key, at: now };
    setReloadKey((current) => current + 1);
  }, [incidentId, token]);

  return {
    incident,
    loading,
    loadError,
    accessStatus: mutationAccess ?? (isCurrent ? loaded.accessStatus : null),
    requiresReload,
    decision,
    handleDecisionSelect,
    selectedPriority,
    setSelectedPriority,
    rejectReason,
    setRejectReason,
    justification,
    setJustification,
    handleSubmit,
    submitting,
    submitError,
    outcome,
    setIncident,
    reset,
    refreshImages,
  };
}
