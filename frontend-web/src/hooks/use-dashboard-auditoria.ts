import { useCallback, useEffect, useRef, useState } from 'react';

import { consultarEventos, consultarIndicadores, ErrorAuditoria } from '../services/auditoria.service';
import type { FiltrosAuditoria, Granularidad, IndicadoresAuditoria, ListadoAuditoria } from '../types/auditoria';
import { filtrosIniciales, validarFiltros } from '../utils/filtros-auditoria';

export interface RecursoAuditoria<T> { clave: string; datos?: T; error?: Error }
export function useDashboardAuditoria(token: string, alExpirar: () => void) {
  const [filtros, fijarFiltros] = useState<FiltrosAuditoria>(() => validarFiltros(filtrosIniciales()).filtros ?? {});
  const [limite, fijarLimite] = useState(20);
  const [cursor, fijarCursor] = useState<string | undefined>();
  const [revision, fijarRevision] = useState(0);
  const [prohibido, fijarProhibido] = useState(false);
  const [listado, fijarListado] = useState<RecursoAuditoria<ListadoAuditoria> | null>(null);
  const [granularidad, fijarGranularidad] = useState<Granularidad>('day');
  const [indicadores, fijarIndicadores] = useState<RecursoAuditoria<IndicadoresAuditoria> | null>(null);
  const bloqueo = useRef(false);
  const alExpirarRef = useRef(alExpirar);
  useEffect(() => { alExpirarRef.current = alExpirar; }, [alExpirar]);
  const invalidarAcceso = useCallback((error: unknown) => {
    if (error instanceof ErrorAuditoria && (error.estado === 401 || error.estado === 403)) {
      bloqueo.current = true;
      fijarListado(null);
      fijarIndicadores(null);
      fijarProhibido(true);
      if (error.estado === 401) alExpirarRef.current();
      return true;
    }
    return false;
  }, []);
  const clave = JSON.stringify([token, filtros, limite, cursor, revision]);
  useEffect(() => {
    if (prohibido) return;
    const controlador = new AbortController();
    let vigente = true;
    consultarEventos(token, filtros, limite, cursor, controlador.signal).then((datos) => {
      if (vigente && !bloqueo.current) fijarListado({ clave, datos });
    }).catch((error: unknown) => {
      if (!vigente || bloqueo.current) return;
      if (!invalidarAcceso(error)) fijarListado({ clave, error: error instanceof Error ? error : new Error('Error de consulta.') });
    });
    return () => { vigente = false; controlador.abort(); };
  }, [clave, token, filtros, limite, cursor, prohibido, invalidarAcceso]);

  const claveIndicadores = JSON.stringify([token, filtros, granularidad, revision]);
  useEffect(() => {
    if (prohibido) return;
    const controlador = new AbortController();
    let vigente = true;
    consultarIndicadores(token, filtros, granularidad, controlador.signal).then((datos) => {
      if (vigente && !bloqueo.current) fijarIndicadores({ clave: claveIndicadores, datos });
    }).catch((error: unknown) => {
      if (!vigente || bloqueo.current) return;
      if (!invalidarAcceso(error)) fijarIndicadores({ clave: claveIndicadores,
        error: error instanceof Error ? error : new Error('No se pudieron consultar los indicadores.') });
    });
    return () => { vigente = false; controlador.abort(); };
  }, [claveIndicadores, token, filtros, granularidad, prohibido, invalidarAcceso]);

  const aplicar = (nuevos: FiltrosAuditoria) => {
    fijarFiltros(nuevos); fijarCursor(undefined); fijarRevision((valor) => valor + 1);
  };
  const actualizar = () => { fijarCursor(undefined); fijarRevision((valor) => valor + 1); };
  const cambiarLimite = (valor: number) => { fijarLimite(valor); actualizar(); };
  const actual = !prohibido && listado?.clave === clave ? listado : null;
  return { filtros, limite, claveListado: clave, listado: actual, cargando: !prohibido && actual === null, prohibido,
    indicadores: !prohibido && indicadores?.clave === claveIndicadores ? indicadores : null,
    granularidad, cambiarGranularidad: fijarGranularidad,
    aplicar, actualizar, cambiarLimite, invalidarAcceso,
    siguiente: () => { if (actual?.datos?.nextCursor) fijarCursor(actual.datos.nextCursor); },
    inicio: actualizar, estaEnInicio: cursor === undefined,
  };
}
