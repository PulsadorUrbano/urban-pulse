import { useRef } from 'react';

import { ETIQUETAS_ACCION, ETIQUETAS_ROL } from '../constants/auditoria';
import { BTN_SECONDARY_CLASS, FLOATING_PANEL_CLASS } from '../constants/incident-styles';
import { useDetalleAuditoria } from '../hooks/use-detalle-auditoria';
import { useDialogDismiss } from '../hooks/use-dialog-dismiss';
import { ErrorAuditoria } from '../services/auditoria.service';
import type { CampoCambio, EventoAuditoria, ValorCambio } from '../types/auditoria';
import { describirValor, sinCambio } from '../utils/formato-auditoria';

const CAMPOS: Record<CampoCambio, string> = { status: 'Estado', priority: 'Prioridad', categoryId: 'Categoría',
  urbanAssetId: 'Activo urbano', departmentId: 'Departamento', teamId: 'Equipo', technicianId: 'Técnico', imageIds: 'Imágenes' };
function Valor({ valor }: { valor: ValorCambio | undefined }) {
  return Array.isArray(valor) && valor.length > 0
    ? <ul className="space-y-1">{valor.map((id) => <li key={id} className="break-all font-mono">{id}</li>)}</ul>
    : <span className="break-all">{describirValor(valor)}</span>;
}
export function ContenidoEventoAuditoria({ evento }: { evento: EventoAuditoria }) {
  const metadatos = [
    ['Evento', evento.eventId], ['Incidencia', evento.incidentId], ['Versión de esquema', evento.schemaVersion],
    ['Versión de incidencia', evento.incidentVersion], ['Acción', ETIQUETAS_ACCION[evento.action]],
    ['Tipo de actor', evento.actor.type === 'user' ? 'Usuario' : 'Servicio'], ['Identidad del actor', evento.actor.id],
    ['Rol histórico', evento.actor.type === 'user' ? ETIQUETAS_ROL[evento.actor.role] : 'No incluido (actor de servicio)'],
    ['Operación (UTC)', evento.occurredAt], ['Primera recepción (UTC)', evento.receivedAt],
    ['Correlación histórica', evento.correlationId],
  ];
  const campos = Object.keys(CAMPOS).filter((campo) => Object.hasOwn(evento.changes, campo)
    || (campo === 'status' && evento.action === 'incident.assignment_changed'));
  return <div className="space-y-5">
    <dl className="grid gap-3 text-xs sm:grid-cols-2">
      {metadatos.map(([etiqueta, valor]) => <div key={etiqueta} className="min-w-0">
        <dt className="font-medium text-zinc-600 dark:text-zinc-400">{etiqueta}</dt>
        <dd className="mt-1 break-all">{valor}</dd>
      </div>)}
    </dl>
    <section aria-labelledby="motivo-evento"><h3 id="motivo-evento" className="text-sm font-semibold">Motivo</h3>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm">{evento.reason?.text ?? 'Sin motivo registrado'}</p>
      {evento.reason?.truncated && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">El motivo está truncado en el registro de auditoría.</p>}
    </section>
    <section aria-labelledby="cambios-evento"><h3 id="cambios-evento" className="mb-2 text-sm font-semibold">Valores anteriores y nuevos</h3>
      <div className="space-y-3">{campos.map((campo) => {
        const entrada = Object.entries(evento.changes).find(([clave]) => clave === campo)?.[1];
        const etiqueta = Object.entries(CAMPOS).find(([clave]) => clave === campo)?.[1];
        return <section key={campo} className="rounded-md border border-zinc-200 p-3 dark:border-zinc-700">
          <h4 className="mb-2 text-xs font-semibold">{etiqueta}{entrada && sinCambio(entrada) && ' · Sin cambio'}</h4>
          <dl className="grid gap-3 text-xs sm:grid-cols-2"><div className="min-w-0"><dt className="mb-1 text-zinc-600 dark:text-zinc-400">Anterior</dt><dd><Valor valor={entrada?.before} /></dd></div>
            <div className="min-w-0"><dt className="mb-1 text-zinc-600 dark:text-zinc-400">Nuevo</dt><dd><Valor valor={entrada?.after} /></dd></div></dl>
        </section>;
      })}</div>
    </section>
  </div>;
}
export function DetalleAuditoria({ token, evento, alCerrar, invalidarAcceso }: {
  token: string; evento: string; alCerrar: () => void; invalidarAcceso: (error: unknown) => boolean;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const cierre = useRef<HTMLButtonElement>(null);
  const { resultado, reintentar } = useDetalleAuditoria(token, evento, invalidarAcceso);
  useDialogDismiss(true, alCerrar, { containerRef: contenedor, initialFocusRef: cierre });
  return <div className="up-modal-backdrop fixed inset-0 z-50 overflow-y-auto bg-zinc-950/45 p-3 backdrop-blur-sm dark:bg-black/60 sm:p-6">
    <div ref={contenedor} role="dialog" aria-modal="true" aria-labelledby="titulo-detalle-auditoria" tabIndex={-1}
      className={`${FLOATING_PANEL_CLASS} up-modal-panel mx-auto w-full max-w-3xl p-4 sm:p-6`}>
      <div className="mb-5 flex items-center justify-between gap-3"><h2 id="titulo-detalle-auditoria" className="text-base font-semibold">Detalle del evento</h2>
        <button ref={cierre} type="button" className={`${BTN_SECONDARY_CLASS} h-9 px-3 text-xs`} onClick={alCerrar}>Cerrar detalle</button>
      </div>
      {!resultado && <p role="status">Cargando evento.</p>}
      {resultado?.error && <div role="alert" className="space-y-3 text-sm">
        <p>{resultado.error.message}</p>
        {resultado.error instanceof ErrorAuditoria && resultado.error.correlacion
          && <p className="break-all text-xs">Correlación de la petición fallida: {resultado.error.correlacion}</p>}
        <button type="button" className="text-blue-700 underline dark:text-blue-400" onClick={reintentar}>Reintentar detalle</button>
      </div>}
      {resultado?.datos && <ContenidoEventoAuditoria evento={resultado.datos} />}
    </div>
  </div>;
}
