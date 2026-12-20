import { useEffect, useState } from 'react';

import { consultarDetalle } from '../services/auditoria.service';
import type { EventoAuditoria } from '../types/auditoria';
import type { RecursoAuditoria } from './use-dashboard-auditoria';

export function useDetalleAuditoria(token: string, evento: string, invalidarAcceso: (error: unknown) => boolean) {
  const [revision, fijarRevision] = useState(0);
  const [resultado, fijarResultado] = useState<RecursoAuditoria<EventoAuditoria> | null>(null);
  const clave = JSON.stringify([token, evento, revision]);
  useEffect(() => {
    const controlador = new AbortController();
    let vigente = true;
    consultarDetalle(token, evento, controlador.signal).then((datos) => {
      if (vigente) fijarResultado({ clave, datos });
    }).catch((error: unknown) => {
      if (!vigente || invalidarAcceso(error)) return;
      fijarResultado({ clave, error: error instanceof Error ? error : new Error('No se pudo consultar el evento.') });
    });
    return () => { vigente = false; controlador.abort(); };
  }, [clave, token, evento, invalidarAcceso]);
  return { resultado: resultado?.clave === clave ? resultado : null, reintentar: () => fijarRevision((valor) => valor + 1) };
}
