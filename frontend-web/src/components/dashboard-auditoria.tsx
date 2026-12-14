import { useState } from 'react';

import { BTN_SECONDARY_CLASS } from '../constants/incident-styles';
import { ETIQUETAS_ACCION } from '../constants/auditoria';
import { useDashboardAuditoria } from '../hooks/use-dashboard-auditoria';
import type { BackendUser } from '../types/user';
import { AppHeader } from './app-header';
import { FiltrosAuditoriaFormulario } from './filtros-auditoria';
import { DetalleAuditoria } from './detalle-auditoria';
import { HistorialAuditoria } from './historial-auditoria';
import { IndicadoresAuditoriaVista } from './indicadores-auditoria';
import { LogoutModal } from './logout-modal';

export interface DashboardAuditoriaProps {
  user: BackendUser;
  token: string;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  onBack: () => void;
  onSessionExpired: () => void;
}
export function DashboardAuditoria({ user, token, isDarkMode, onToggleTheme, onLogout, onBack, onSessionExpired }: DashboardAuditoriaProps) {
  const estado = useDashboardAuditoria(token, onSessionExpired);
  const [cerrando, fijarCerrando] = useState(false);
  const [seleccion, fijarSeleccion] = useState<{ evento: string; clave: string } | null>(null);
  const inicioCobertura = estado.listado?.datos?.coverageStartedAt ?? estado.indicadores?.datos?.coverageStartedAt;
  return <>
    <AppHeader user={user} isDarkMode={isDarkMode} onToggleTheme={onToggleTheme} onRequestLogout={() => fijarCerrando(true)}
      extraActions={user.role === 'admin' && !estado.prohibido
        && <button type="button" className="text-xs text-blue-700 dark:text-blue-400" onClick={onBack}>Incidencias</button>} />
    <main className="mx-auto max-w-[1440px] space-y-4 px-4 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-bold">Auditoría</h1>
        {!estado.prohibido && <button type="button" onClick={estado.actualizar}
          className={`${BTN_SECONDARY_CLASS} h-9 px-3 text-sm`}>Actualizar desde el inicio</button>}
      </div>
      {estado.prohibido ? <div role="alert"><p>Ya no tienes permiso para consultar auditoría. Los datos se han descartado.</p>
        <button type="button" className="mt-3 underline" onClick={onLogout}>Volver a iniciar sesión</button>
      </div> : <>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">Los cambios pueden tardar en aparecer.{' '}
          {inicioCobertura ? `Inicio de cobertura comunicado por el servidor (UTC): ${inicioCobertura}.`
            : 'El inicio de cobertura no está confirmado.'}{' '}
          Estos resultados no garantizan un historial completo. No hay una medición disponible del retraso.</p>
        <FiltrosAuditoriaFormulario alAplicar={estado.aplicar} />
        <p className="break-words text-xs">Filtros aplicados: desde {estado.filtros.from} hasta {estado.filtros.to} (UTC)
          {estado.filtros.incidentId && ` · Incidencia: ${estado.filtros.incidentId}`}
          {estado.filtros.actorType && ` · Tipo de actor: ${estado.filtros.actorType === 'user' ? 'Usuario' : 'Servicio'}`}
          {estado.filtros.actorId && ` · Actor: ${estado.filtros.actorId}`}
          {estado.filtros.action && ` · Acción: ${ETIQUETAS_ACCION[estado.filtros.action]}`}</p>
        <IndicadoresAuditoriaVista recurso={estado.indicadores} granularidad={estado.granularidad}
          alCambiar={estado.cambiarGranularidad} alReintentar={estado.actualizar} />
        <HistorialAuditoria estado={estado} alAbrir={(evento) => fijarSeleccion({ evento: evento.eventId, clave: estado.claveListado })} />
      </>}
    </main>
    {cerrando && <LogoutModal onCancel={() => fijarCerrando(false)} onConfirm={onLogout} />}
    {!estado.prohibido && seleccion?.clave === estado.claveListado && <DetalleAuditoria token={token}
      evento={seleccion.evento} alCerrar={() => fijarSeleccion(null)} invalidarAcceso={estado.invalidarAcceso} />}
  </>;
}
