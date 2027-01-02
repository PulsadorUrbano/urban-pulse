import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowUpDown, Calendar, RotateCcw, SlidersHorizontal, Tag } from 'lucide-react';

import {
  PRIORITY_LABELS,
  SORT_ORDER_LABELS,
  STATUS_FILTER_OPTIONS,
  STATUS_LABELS,
} from '../constants/incident-labels';
import {
  ALERT_CLASSES,
  BTN_SECONDARY_CLASS,
  CONTROL_BASE_CLASS,
  FLOATING_PANEL_CLASS,
  PANEL_CLASS,
  PRIORITY_DOT_CLASSES,
} from '../constants/incident-styles';
import type { useIncidentCategories } from '../hooks/use-incident-categories';
import type { useIncidentFilters } from '../hooks/use-incident-filters';
import type { IncidentPriority, IncidentSortOrder } from '../types/incident';

interface IncidentFiltersProps {
  controls: ReturnType<typeof useIncidentFilters>;
  categories: ReturnType<typeof useIncidentCategories>;
  showSort?: boolean;
}

const SORT_ORDERS: readonly IncidentSortOrder[] = ['newest', 'oldest'];
const PRIORITIES: readonly IncidentPriority[] = ['high', 'medium', 'low'];

function segmentClass(active: boolean): string {
  return active
    ? 'up-pressable inline-flex h-7 items-center gap-1.5 rounded bg-white px-2.5 text-xs font-semibold text-zinc-900 shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-zinc-900 dark:bg-zinc-800 dark:text-zinc-100 dark:focus-visible:outline-zinc-100'
    : 'up-pressable inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 dark:focus-visible:outline-zinc-100';
}

function formatDateRangeLabel(from: string | null, to: string | null): string {
  if (from && to) return `${from} – ${to}`;
  if (from) return `Desde ${from}`;
  if (to) return `Hasta ${to}`;
  return 'Fechas';
}

export function IncidentFilters({ controls, categories, showSort = true }: IncidentFiltersProps) {
  const { filters, isActive, setStatus, setOrder, setFrom, setTo, setPriority, setCategory, reset } = controls;
  const [datesOpen, setDatesOpen] = useState(false);
  const datesRef = useRef<HTMLDivElement>(null);
  const hasSelectedCategory = categories.items.some((category) => category.id === filters.categoryId);
  const hasDateFilter = Boolean(filters.from || filters.to);

  useEffect(() => {
    if (!datesOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !datesRef.current?.contains(event.target)) {
        setDatesOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDatesOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [datesOpen]);

  return (
    <form
      aria-label="Filtros de incidencias"
      onSubmit={(event) => event.preventDefault()}
      className={`${PANEL_CLASS} mb-2.5 px-2.5 py-2`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex items-center rounded-md border border-zinc-200/90 bg-zinc-100/90 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
          role="group"
          aria-label="Filtrar por prioridad"
        >
          <button
            type="button"
            aria-pressed={filters.priority === 'all'}
            aria-label="Todas las prioridades"
            onClick={() => setPriority('all')}
            className={segmentClass(filters.priority === 'all')}
          >
            Todas
          </button>
          {PRIORITIES.map((priority) => {
            const active = filters.priority === priority;
            return (
              <button
                key={priority}
                type="button"
                aria-pressed={active}
                onClick={() => setPriority(active ? 'all' : priority)}
                className={segmentClass(active)}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT_CLASSES[priority]}`} aria-hidden="true" />
                <span>{PRIORITY_LABELS[priority]}</span>
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[148px] flex-1 sm:flex-initial">
          <SlidersHorizontal
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <select
            aria-label="Estado"
            value={filters.status}
            onChange={(event) => setStatus(event.target.value)}
            className={`up-select ${CONTROL_BASE_CLASS} w-full pl-7 pr-7`}
          >
            <option value="all">Todos los estados</option>
            {STATUS_FILTER_OPTIONS.map((status) => (
              <option key={status} value={status}>{STATUS_LABELS[status]}</option>
            ))}
          </select>
        </div>

        <div className="relative min-w-[164px] flex-1 sm:flex-initial">
          <Tag
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <select
            aria-label="Categoría"
            value={filters.categoryId ?? ''}
            onChange={(event) => setCategory(event.target.value)}
            disabled={categories.loading || (!categories.items.length && !filters.categoryId)}
            aria-busy={categories.loading}
            className={`up-select ${CONTROL_BASE_CLASS} w-full pl-7 pr-7`}
          >
            <option value="">Todas las categorías</option>
            {filters.categoryId && !hasSelectedCategory && (
              <option value={filters.categoryId}>Categoría seleccionada</option>
            )}
            {categories.items.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </div>

        {showSort && <div className="relative min-w-[144px] flex-1 sm:flex-initial">
          <ArrowUpDown
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <select
            aria-label="Orden del listado"
            value={filters.order}
            onChange={(event) => setOrder(event.target.value)}
            className={`up-select ${CONTROL_BASE_CLASS} w-full pl-7 pr-7`}
          >
            {SORT_ORDERS.map((order) => (
              <option key={order} value={order}>{SORT_ORDER_LABELS[order]}</option>
            ))}
          </select>
        </div>}

        <div ref={datesRef} className="relative">
          <button
            type="button"
            aria-expanded={datesOpen}
            aria-haspopup="dialog"
            onClick={() => setDatesOpen((open) => !open)}
            className={`${BTN_SECONDARY_CLASS} h-8 px-2.5 text-xs tabular-nums ${
              hasDateFilter
                ? 'border-zinc-900 text-zinc-900 dark:border-zinc-200 dark:text-zinc-100'
                : ''
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
            <span>{formatDateRangeLabel(filters.from, filters.to)}</span>
          </button>

          {datesOpen && (
            <div
              role="dialog"
              aria-label="Filtrar por rango de fechas"
              className={`${FLOATING_PANEL_CLASS} up-popover absolute right-0 top-full z-30 mt-1.5 w-64 space-y-2.5 p-3`}
            >
              <label className="block space-y-1">
                <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Desde</span>
                <input
                  type="date"
                  aria-label="Desde"
                  value={filters.from ?? ''}
                  max={filters.to ?? undefined}
                  onChange={(event) => setFrom(event.target.value)}
                  className={`${CONTROL_BASE_CLASS} w-full px-2.5 tabular-nums`}
                />
              </label>
              <label className="block space-y-1">
                <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Hasta</span>
                <input
                  type="date"
                  aria-label="Hasta"
                  value={filters.to ?? ''}
                  min={filters.from ?? undefined}
                  onChange={(event) => setTo(event.target.value)}
                  className={`${CONTROL_BASE_CLASS} w-full px-2.5 tabular-nums`}
                />
              </label>
              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setFrom('');
                    setTo('');
                  }}
                  className="text-xs font-medium text-zinc-600 underline hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  Limpiar fechas
                </button>
              )}
            </div>
          )}
        </div>

        {isActive && (
          <button
            type="button"
            onClick={() => {
              setDatesOpen(false);
              reset();
            }}
            className={`${BTN_SECONDARY_CLASS} ml-auto h-8 px-2.5 text-xs`}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Limpiar</span>
          </button>
        )}
      </div>

      {categories.loading && (
        <p
          role="status"
          className="mt-2 border-t border-zinc-100 pt-1.5 text-xs text-zinc-500 dark:border-zinc-800/70 dark:text-zinc-400"
        >
          Cargando categorías…
        </p>
      )}
      {categories.error && (
        <div className={`${ALERT_CLASSES.red} mt-2 items-center py-1.5`}>
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
          <p role="alert" className="min-w-0 flex-1 font-medium">{categories.error}</p>
          <button type="button" onClick={categories.retry} className="shrink-0 font-semibold underline">
            Reintentar categorías
          </button>
        </div>
      )}
      {!categories.loading && !categories.error && categories.items.length === 0 && (
        <p className="mt-2 border-t border-zinc-100 pt-1.5 text-xs text-zinc-500 dark:border-zinc-800/70 dark:text-zinc-400">
          Sin catálogo
        </p>
      )}
    </form>
  );
}
