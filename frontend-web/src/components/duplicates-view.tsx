import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, RefreshCw } from 'lucide-react';

import { PRIORITY_LABELS, STATUS_LABELS } from '../constants/incident-labels';
import {
  ALERT_CLASSES,
  BADGE_BASE_CLASS,
  BTN_PRIMARY_CLASS,
  BTN_SECONDARY_CLASS,
  NEUTRAL_BADGE_CLASS,
  PANEL_CLASS,
  PRIORITY_BADGE_CLASSES,
  STATUS_BADGE_CLASSES,
} from '../constants/incident-styles';
import { useCursorPages } from '../hooks/use-cursor-pages';
import { fetchDuplicateCandidates } from '../services/incident-group.service';
import type { CandidateIncident, DuplicateCandidate, MergeResult } from '../types/incident-group';
import type { SessionUser } from '../types/user';
import { describeReasons } from '../utils/candidate-reasons';
import { formatDateTime } from '../utils/format-date';
import { AppHeader } from './app-header';
import { LogoutModal } from './logout-modal';
import { MergeDialog } from './merge-dialog';

interface DuplicatesViewProps {
  user: SessionUser;
  token: string;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  onBack: () => void;
  onOpenIncident: (id: string) => void;
}

function keyOfCandidate({ principal, child }: DuplicateCandidate): string {
  return [principal.id, child.id].sort().join();
}

function CandidateCard({ incident }: { incident: CandidateIncident }) {
  return (
    <div className="min-w-0 rounded-md border border-zinc-200/90 p-3 dark:border-zinc-800">
      <h3 className="break-words text-sm font-semibold text-zinc-900 dark:text-zinc-100">{incident.title}</h3>
      <p className="mt-1 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{formatDateTime(incident.createdAt)}</p>
      <p className="mt-2 flex flex-wrap gap-1.5">
        <span className={`${BADGE_BASE_CLASS} ${STATUS_BADGE_CLASSES[incident.status]}`}>{STATUS_LABELS[incident.status]}</span>
        <span className={`${BADGE_BASE_CLASS} ${PRIORITY_BADGE_CLASSES[incident.priority]}`}>
          Prioridad {PRIORITY_LABELS[incident.priority].toLowerCase()}
        </span>
      </p>
    </div>
  );
}

export function DuplicatesView({
  user, token, isDarkMode, onToggleTheme, onLogout, onBack, onOpenIncident,
}: DuplicatesViewProps) {
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) => fetchDuplicateCandidates(token, cursor, signal),
    [token],
  );
  const candidates = useCursorPages(load, keyOfCandidate);
  const [selected, setSelected] = useState<DuplicateCandidate | null>(null);
  const [merged, setMerged] = useState<MergeResult | null>(null);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Al entrar y después de unir: la pareja desaparece y el foco no debe perderse con ella.
  useEffect(() => { titleRef.current?.focus(); }, [merged]);
  useEffect(() => { if (candidates.accessStatus === 401) onLogout(); }, [candidates.accessStatus, onLogout]);

  const handleMerged = (result: MergeResult) => {
    setSelected(null);
    setMerged(result);
    candidates.reload();
  };

  return (
    <>
      <AppHeader
        user={user}
        isDarkMode={isDarkMode}
        onToggleTheme={onToggleTheme}
        onRequestLogout={() => setShowLogoutModal(true)}
        maxWidthClass="max-w-6xl"
      />
      <main className="mx-auto w-full max-w-6xl px-4 py-3.5 sm:px-5">
        <nav aria-label="Navegación de incidencias" className="mb-3">
          <button type="button" onClick={onBack} className={`${BTN_SECONDARY_CLASS} h-8 px-2.5 text-xs`}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Volver al listado</span>
          </button>
        </nav>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-2xl">
            <h1 ref={titleRef} tabIndex={-1} className="text-xl font-bold tracking-tight text-zinc-900 outline-none dark:text-zinc-100">
              Posibles duplicadas
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Parejas de incidencias que podrían ser el mismo problema. Compáralas antes de unirlas.
            </p>
          </div>
          <button
            type="button"
            onClick={candidates.reload}
            disabled={candidates.loading}
            className={`${BTN_SECONDARY_CLASS} h-9 px-3 text-xs`}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualizar
          </button>
        </div>

        {merged && (
          <div role="status" className={`${ALERT_CLASSES.emerald} mb-3`}>
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <div>
              <p className="font-medium">«{merged.child.title}» se ha unido a «{merged.principal.title}».</p>
              <button type="button" onClick={() => onOpenIncident(merged.principal.id)} className="mt-1 font-semibold underline">
                Abrir la principal
              </button>
            </div>
          </div>
        )}

        <ul className="space-y-3">
          {candidates.items.map((candidate) => (
            <li key={keyOfCandidate(candidate)} className={`${PANEL_CLASS} p-4`}>
              <div className="grid gap-3 sm:grid-cols-2">
                <CandidateCard incident={candidate.principal} />
                <CandidateCard incident={candidate.child} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <ul aria-label="Por qué se sugiere" className="flex flex-wrap gap-1.5">
                  {describeReasons(candidate.reasons).map((reason) => (
                    <li key={reason} className={NEUTRAL_BADGE_CLASS}>{reason}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setSelected(candidate)}
                  aria-label={`Comparar y unir «${candidate.principal.title}» y «${candidate.child.title}»`}
                  className={`${BTN_PRIMARY_CLASS} h-9 px-3.5 text-xs`}
                >
                  Comparar y unir
                </button>
              </div>
            </li>
          ))}
        </ul>

        {candidates.loading && (
          <p role="status" className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">Buscando posibles duplicadas…</p>
        )}
        {candidates.error && (
          <div role="alert" className={`${ALERT_CLASSES.red} mt-3`}>
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
            <div>
              <p className="font-medium">{candidates.error}</p>
              <button type="button" onClick={candidates.retry} className="mt-1.5 font-semibold underline">Reintentar</button>
            </div>
          </div>
        )}
        {!candidates.loading && !candidates.error && candidates.items.length === 0 && (
          <p className={`${PANEL_CLASS} px-4 py-10 text-center text-sm text-zinc-600 dark:text-zinc-400`}>
            No hay posibles duplicadas por revisar.
          </p>
        )}
        {candidates.hasMore && !candidates.loading && !candidates.error && (
          <button type="button" onClick={candidates.loadMore} className={`${BTN_SECONDARY_CLASS} mx-auto mt-3 flex h-9 px-4 text-xs`}>
            Cargar más
          </button>
        )}
      </main>

      {selected && (
        <MergeDialog
          candidate={selected}
          token={token}
          onMerged={handleMerged}
          onClose={() => setSelected(null)}
          onLogout={onLogout}
        />
      )}
      {showLogoutModal && <LogoutModal onCancel={() => setShowLogoutModal(false)} onConfirm={onLogout} />}
    </>
  );
}
