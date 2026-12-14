import { ETIQUETAS_ACCION, ETIQUETAS_ROL, CONTROL_AUDITORIA } from '../constants/auditoria';
import { BTN_SECONDARY_CLASS, PANEL_CLASS } from '../constants/incident-styles';
import type { ResumenAuditoria } from '../types/auditoria';
import type { useDashboardAuditoria } from '../hooks/use-dashboard-auditoria';

export function HistorialAuditoria({ estado, alAbrir }: {
  estado: ReturnType<typeof useDashboardAuditoria>; alAbrir?: (evento: ResumenAuditoria) => void;
}) {
  const { listado, cargando } = estado;
  return <section className={`${PANEL_CLASS} min-w-0 p-4`} aria-labelledby="titulo-historial" aria-busy={cargando}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 id="titulo-historial" className="text-sm font-semibold">Historial de operaciones</h2>
      <label className="flex items-center gap-2 text-xs">Eventos por consulta
        <select className={`${CONTROL_AUDITORIA} w-auto`} value={estado.limite}
          onChange={(evento) => estado.cambiarLimite(Number(evento.target.value))}>
          {[20, 50, 100].map((valor) => <option key={valor} value={valor}>{valor}</option>)}
        </select>
      </label>
    </div>
    {cargando && <p role="status" className="py-8 text-center text-sm">Cargando historial.</p>}
    {listado?.error && <div role="alert" className="space-y-2 text-sm text-red-700 dark:text-red-400">
      <p>{listado.error.message}</p><button type="button" className="underline" onClick={estado.actualizar}>Reintentar</button>
    </div>}
    {listado?.datos && <>
      {listado.datos.items.length === 0 ? <p className="py-6 text-sm">No hay eventos registrados para estos filtros.</p>
        : <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {listado.datos.items.map((evento) => <li key={evento.eventId} className="space-y-1 py-3 text-xs">
            <div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-medium">{ETIQUETAS_ACCION[evento.action]}</h3>
              {alAbrir && <button type="button" onClick={() => alAbrir(evento)}
                aria-label={`Ver detalle del evento ${evento.eventId}`} className="text-blue-700 underline dark:text-blue-400">Ver detalle</button>}
            </div>
            <p className="break-all">Incidencia: <span className="font-mono">{evento.incidentId}</span> · Versión {evento.incidentVersion}</p>
            <p className="break-all">{evento.actor.type === 'user' ? 'Usuario' : 'Servicio'}: {evento.actor.id}
              {evento.actor.type === 'user' && ` · Rol histórico: ${ETIQUETAS_ROL[evento.actor.role]}`}</p>
            <p>Operación (UTC): <time dateTime={evento.occurredAt}>{evento.occurredAt}</time></p>
            <p className="text-zinc-600 dark:text-zinc-400">Primera recepción (UTC): <time dateTime={evento.receivedAt}>{evento.receivedAt}</time></p>
          </li>)}
        </ul>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={estado.estaEnInicio} onClick={estado.inicio}
          className={`${BTN_SECONDARY_CLASS} h-9 px-3 text-xs disabled:opacity-50`}>Volver al inicio</button>
        <button type="button" disabled={!listado.datos.nextCursor} onClick={estado.siguiente}
          className={`${BTN_SECONDARY_CLASS} h-9 px-3 text-xs disabled:opacity-50`}>Siguiente</button>
      </div>
      <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">Orden: operación más reciente primero. Pueden llegar eventos anteriores;
        actualiza desde el inicio para volver a consultarlos. El fin de esta consulta no acredita un historial completo.</p>
    </>}
  </section>;
}
