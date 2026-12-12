import { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowLeft } from 'lucide-react';

import { ALERT_CLASSES } from '../constants/incident-styles';
import { startDemoAssignment } from '../services/assignment.service';
import type { IncidentDetail } from '../types/incident';
import { IncidentAssignmentView } from './incident-assignment-view';

interface IncidentAssignmentDemoProps {
  onBack?: () => void;
}

export function IncidentAssignmentDemo({ onBack }: IncidentAssignmentDemoProps) {
  const [data, setData] = useState<Awaited<ReturnType<typeof startDemoAssignment>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    startDemoAssignment().then(
      (result) => { if (active) setData(result); },
      () => { if (active) setError('No se pudo cargar la demostración.'); },
    );
    return () => { active = false; };
  }, []);

  const handleSaved = (incident: IncidentDetail) => {
    setData((current) => current && { ...current, incident });
  };

  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-4 text-zinc-900 dark:text-zinc-100 sm:px-6">
      {onBack && (
        <nav aria-label="Navegación de incidencias">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-[0.98] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Volver al listado</span>
          </button>
        </nav>
      )}

      <h1 className="text-xl font-bold tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-100">
        Demostración de asignación
      </h1>

      <div role="status" className={ALERT_CLASSES.amber}>
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <p className="font-medium">Modo demostración. Los cambios solo se guardan en memoria.</p>
      </div>

      {error ? (
        <div role="alert" className={ALERT_CLASSES.red}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
          <p className="font-medium">{error}</p>
        </div>
      ) : data ? (
        <IncidentAssignmentView incident={data.incident} mode={{ demoOptions: data.options }} onSaved={handleSaved} />
      ) : (
        <p role="status" className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Cargando demostración…
        </p>
      )}
    </main>
  );
}
