import { useState, type FormEvent } from 'react';

import { CONTROL_AUDITORIA, ETIQUETAS_ACCION } from '../constants/auditoria';
import { BTN_SECONDARY_CLASS, PANEL_CLASS } from '../constants/incident-styles';
import { ACCIONES_AUDITORIA, type FiltrosAuditoria } from '../types/auditoria';
import { filtrosIniciales, validarFiltros, type BorradorAuditoria, type ErroresFiltros } from '../utils/filtros-auditoria';

interface Props { alAplicar: (filtros: FiltrosAuditoria) => void }
export function FiltrosAuditoriaFormulario({ alAplicar }: Props) {
  const [borrador, fijarBorrador] = useState(filtrosIniciales);
  const [errores, fijarErrores] = useState<ErroresFiltros>({});
  const cambiar = (campo: keyof BorradorAuditoria, valor: string) => {
    fijarBorrador((previo) => ({ ...previo, [campo]: valor, ...(campo === 'actorType' ? { actorId: '' } : {}) }));
  };
  const aplicar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const resultado = validarFiltros(borrador);
    fijarErrores(resultado.errores);
    if (resultado.filtros) alAplicar(resultado.filtros);
    else {
      const campo = Object.keys(resultado.errores)[0];
      evento.currentTarget.querySelector<HTMLElement>(`[name="${campo}"]`)?.focus();
    }
  };
  const etiquetas = { incidentId: 'UUID de incidencia', actorType: 'Tipo de actor', actorId: 'Identidad del actor',
    action: 'Acción', from: 'Desde (UTC)', to: 'Hasta (UTC)' };
  return <form onSubmit={aplicar} noValidate className={`${PANEL_CLASS} space-y-3 p-4`} aria-label="Filtros de auditoría">
    <p className="text-xs text-zinc-600 dark:text-zinc-400">Fechas en UTC, ambos días incluidos. Máximo 366 días.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {(['incidentId', 'actorType', 'actorId', 'action', 'from', 'to'] as const).map((campo) => {
        const propiedades = { id: `audit-${campo}`, name: campo, value: borrador[campo],
          'aria-invalid': Boolean(errores[campo]), 'aria-describedby': errores[campo] ? `error-${campo}` : undefined,
          className: CONTROL_AUDITORIA, onChange: (evento: { target: { value: string } }) => cambiar(campo, evento.target.value) };
        return <div key={campo} className="min-w-0">
          <label htmlFor={propiedades.id} className="mb-1 block text-xs font-medium">{etiquetas[campo]}</label>
          {campo === 'actorType' ? <select {...propiedades}>
            <option value="">Todos</option><option value="user">Usuario</option><option value="service">Servicio</option>
          </select> : campo === 'action' ? <select {...propiedades}><option value="">Todas</option>
            {ACCIONES_AUDITORIA.map((accion) => <option key={accion} value={accion}>{ETIQUETAS_ACCION[accion]}</option>)}
          </select> : <input {...propiedades} type={campo === 'from' || campo === 'to' ? 'date' : 'text'}
            min={campo === 'from' || campo === 'to' ? '0001-01-01' : undefined}
            max={campo === 'from' || campo === 'to' ? '9999-12-31' : undefined}
            placeholder={campo === 'actorId' && borrador.actorType === 'service' ? 'backend.priority' : undefined} />}
          {errores[campo] && <p id={`error-${campo}`} role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">{errores[campo]}</p>}
        </div>;
      })}
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="h-9 rounded-md bg-blue-700 px-3 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500">Aplicar filtros</button>
      <button type="button" className={`${BTN_SECONDARY_CLASS} h-9 px-3 text-sm`} onClick={() => {
        const iniciales = filtrosIniciales();
        fijarBorrador(iniciales); fijarErrores({});
        const resultado = validarFiltros(iniciales);
        if (resultado.filtros) alAplicar(resultado.filtros);
      }}>Limpiar filtros (30 días UTC)</button>
    </div>
  </form>;
}
