import { CONTROL_AUDITORIA, ETIQUETAS_ACCION } from '../constants/auditoria';
import { PANEL_CLASS } from '../constants/incident-styles';
import type { RecursoAuditoria } from '../hooks/use-dashboard-auditoria';
import type { Granularidad, IndicadoresAuditoria } from '../types/auditoria';

export function IndicadoresAuditoriaVista({ recurso, granularidad, alCambiar, alReintentar }: {
  recurso: RecursoAuditoria<IndicadoresAuditoria> | null; granularidad: Granularidad;
  alCambiar: (valor: Granularidad) => void; alReintentar: () => void;
}) {
  const datos = recurso?.datos;
  const maximo = Math.max(1, ...(datos?.series.map((periodo) => periodo.count) ?? []));
  return <section className={`${PANEL_CLASS} min-w-0 space-y-4 p-4`} aria-labelledby="titulo-indicadores" aria-busy={!recurso}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="titulo-indicadores" className="text-sm font-semibold">Indicadores de actividad</h2>
      <label className="flex items-center gap-2 text-xs">Agrupar por
        <select value={granularidad} className={`${CONTROL_AUDITORIA} w-auto`} onChange={(evento) => {
          const valor = evento.target.value;
          if (valor === 'day' || valor === 'week' || valor === 'month') alCambiar(valor);
        }}><option value="day">Día</option><option value="week">Semana</option><option value="month">Mes</option></select>
      </label>
    </div>
    {!recurso && <p role="status" className="py-8 text-center text-sm">Cargando indicadores.</p>}
    {recurso?.error && <div role="alert" className="space-y-2 text-sm text-red-700 dark:text-red-400">
      <p>{recurso.error.message}</p><button type="button" className="underline" onClick={alReintentar}>Reintentar</button>
    </div>}
    {datos && <>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-md border-l-2 border-blue-700 bg-zinc-50 p-3 dark:border-blue-400 dark:bg-zinc-950">
          <dt className="text-xs text-zinc-600 dark:text-zinc-400">Total de operaciones</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{datos.total}</dd>
        </div>
        {datos.byAction.map(({ action, count }) => <div key={action} className="rounded-md bg-zinc-50 p-3 dark:bg-zinc-950">
          <dt className="text-xs text-zinc-600 dark:text-zinc-400">{ETIQUETAS_ACCION[action]}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{count}</dd>
        </div>)}
      </dl>
      {datos.total === 0 && <p className="text-sm">No hay operaciones registradas para estos filtros.</p>}
      <figure aria-labelledby="titulo-evolucion" className="space-y-2">
        <figcaption id="titulo-evolucion" className="text-xs font-medium">Evolución temporal (UTC)</figcaption>
        <svg role="img" aria-label="Operaciones por período; valores exactos en la tabla de evolución"
          viewBox={`0 0 ${Math.max(120, datos.series.length * 12)} 120`} preserveAspectRatio="none" className="h-36 w-full">
          <line x1="0" y1="105" x2={Math.max(120, datos.series.length * 12)} y2="105" className="stroke-zinc-300 dark:stroke-zinc-700" />
          {datos.series.map((periodo, i) => <rect key={periodo.start} x={i * 12 + 2}
            y={105 - periodo.count / maximo * 100} width="8" height={periodo.count / maximo * 100}
            className="fill-blue-700 dark:fill-blue-400"><title>{`${periodo.start}: ${periodo.count} operaciones`}</title></rect>)}
        </svg>
      </figure>
      <details className="text-xs" open={datos.series.length <= 7}>
        <summary className="cursor-pointer font-medium text-blue-700 dark:text-blue-400">Tabla de evolución temporal ({datos.series.length} períodos)</summary>
        <div className="mt-3 max-h-80 overflow-auto">
          <table className="w-full text-left text-xs tabular-nums"><caption className="mb-2 text-left text-zinc-600 dark:text-zinc-400">
            Intervalos UTC: inicio incluido y fin excluido. Semanas desde el lunes; extremos recortados al rango.</caption>
            <thead><tr className="border-b border-zinc-200 dark:border-zinc-700"><th scope="col" className="p-2">Inicio (incluido)</th>
              <th scope="col" className="p-2">Fin (excluido)</th><th scope="col" className="p-2">Operaciones</th></tr></thead>
            <tbody>{datos.series.map((periodo) => <tr key={periodo.start} className="border-b border-zinc-100 dark:border-zinc-800">
              <th scope="row" className="break-all p-2 font-normal">{periodo.start}</th><td className="break-all p-2">{periodo.end}</td>
              <td className="p-2">{periodo.count}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">Indicadores sobre todo el conjunto filtrado. Las consultas de historial e indicadores
        pueden observar entregas diferentes.</p>
    </>}
  </section>;
}
