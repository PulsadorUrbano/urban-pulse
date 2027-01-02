import { useEffect, useRef, useState } from 'react';

import { changeIncidentStatus, IncidentAccessError } from '../services/incident.service';
import type { IncidentDetail } from '../types/incident';
import type { SessionUser } from '../types/user';
import { getIncidentStatusActions, type IncidentStatusAction } from '../utils/incident-status-actions';

interface StatusActionOptions {
  user: SessionUser;
  incident: IncidentDetail;
  token: string;
  onSaved: (incident: IncidentDetail) => void;
  onLogout: () => void;
}

export function useIncidentStatusAction({ user, incident, token, onSaved, onLogout }: StatusActionOptions) {
  const [selected, setSelected] = useState<IncidentStatusAction | null>(null);
  const [cause, setCause] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requiresReload, setRequiresReload] = useState(false);
  const [saved, setSaved] = useState(false);
  const lock = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const actions = getIncidentStatusActions(user, incident);
  const action = selected && actions.includes(selected) ? selected : actions.length === 1 ? actions[0] : null;
  const canSubmit = Boolean(action && cause.trim() && token && !saving && !requiresReload);

  const submit = async () => {
    if (!canSubmit || !action || lock.current) return;
    lock.current = true;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await changeIncidentStatus(incident.id, { status: action, cause: cause.trim() }, token);
      if (!active.current) return;
      if (updated.id !== incident.id || updated.status !== action) throw new Error('El estado devuelto no coincide con la acción.');
      onSaved(updated);
      setCause('');
      setSelected(null);
      setSaved(true);
    } catch (failure) {
      if (!active.current) return;
      if (failure instanceof IncidentAccessError && failure.status === 401) {
        onLogout();
      } else {
        // Un fallo de red puede ocurrir después de guardar. No repetir sin releer el expediente.
        setError(failure instanceof Error ? failure.message : 'No se pudo confirmar el cambio de estado.');
        setRequiresReload(true);
      }
    } finally {
      lock.current = false;
      if (active.current) setSaving(false);
    }
  };
  return { actions, action, setSelected, cause, setCause, saving, error, requiresReload, saved, canSubmit, submit };
}
