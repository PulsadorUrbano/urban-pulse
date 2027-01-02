import { useEffect, useRef, useState } from 'react';

import { IncidentAccessError } from '../services/incident.service';

export const MAX_GROUP_REASON_LENGTH = 1000;

// Motivo, envío único y errores compartidos por unir y separar. Ante un fallo se puede reintentar:
// el backend comprueba las versiones y no aplica dos veces la misma operación.
export function useGroupMutation<T>(send: (reason: string) => Promise<T>, onDone: (result: T) => void, onLogout: () => void) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const submit = async () => {
    const trimmed = reason.trim();
    if (!trimmed || lock.current) return;
    lock.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await send(trimmed);
      if (active.current) onDone(result);
    } catch (failure) {
      if (!active.current) return;
      if (failure instanceof IncidentAccessError && failure.status === 401) onLogout();
      else setError(failure instanceof Error ? failure.message : 'No se pudo completar la operación.');
    } finally {
      lock.current = false;
      if (active.current) setSaving(false);
    }
  };

  return { reason, setReason, saving, error, clearError: () => setError(null), canSubmit: Boolean(reason.trim()) && !saving, submit };
}
