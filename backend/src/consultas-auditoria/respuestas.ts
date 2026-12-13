import {
  ACCIONES,
  instante,
  uuid,
  limiteExclusivo,
  type ConsultaEstadisticas,
} from './validacion.js';
function exigir(valor: unknown): asserts valor {
  if (!valor) throw new Error('Respuesta interna no válida');
}
function objeto(valor: unknown): Record<string, unknown> {
  exigir(valor !== null && typeof valor === 'object' && !Array.isArray(valor));
  return valor as Record<string, unknown>;
}
function claves(valor: Record<string, unknown>, esperadas: readonly string[]) {
  exigir(
    Object.keys(valor).length === esperadas.length &&
      esperadas.every((clave) => Object.hasOwn(valor, clave)),
  );
}
const ROLES = [
  'civic',
  'admin',
  'administrative',
  'department',
  'team',
  'technician',
  'analyst',
];
const RESUMEN = [
  'eventId',
  'incidentId',
  'incidentVersion',
  'action',
  'actor',
  'occurredAt',
  'receivedAt',
];
function actor(valor: unknown) {
  const a = objeto(valor);
  if (a.type === 'user') {
    claves(a, ['type', 'id', 'role']);
    exigir(typeof a.id === 'string');
    uuid(a.id);
    exigir(typeof a.role === 'string' && ROLES.includes(a.role));
  } else {
    claves(a, ['type', 'id']);
    exigir(a.type === 'service' && a.id === 'backend.priority');
  }
}
function resumen(valor: Record<string, unknown>) {
  exigir(
    typeof valor.eventId === 'string' && typeof valor.incidentId === 'string',
  );
  uuid(valor.eventId, true);
  uuid(valor.incidentId);
  exigir(
    Number.isSafeInteger(valor.incidentVersion) &&
      Number(valor.incidentVersion) > 0,
  );
  exigir(ACCIONES.some((accion) => accion === valor.action));
  exigir(instante(valor.occurredAt) && instante(valor.receivedAt));
  actor(valor.actor);
}
function valorCambio(clave: string, valor: unknown): boolean {
  if (valor === null) return true;
  if (clave === 'status')
    return [
      'reported',
      'validated',
      'rejected',
      'assigned',
      'in_progress',
      'resolved',
      'reopened',
      'closed',
    ].includes(typeof valor === 'string' ? valor : '');
  if (clave === 'priority')
    return ['low', 'medium', 'high'].includes(
      typeof valor === 'string' ? valor : '',
    );
  if (clave === 'imageIds')
    return (
      Array.isArray(valor) &&
      valor.length <= 8 &&
      valor.every((id) => {
        if (typeof id !== 'string') return false;
        uuid(id);
        return true;
      })
    );
  exigir(typeof valor === 'string');
  uuid(valor);
  return true;
}
export function validarDetalle(valor: unknown) {
  const evento = objeto(valor);
  claves(evento, [
    ...RESUMEN,
    'schemaVersion',
    'correlationId',
    'reason',
    'changes',
  ]);
  resumen(evento);
  exigir(
    evento.schemaVersion === 1 && typeof evento.correlationId === 'string',
  );
  uuid(evento.correlationId, true);
  if (evento.reason !== null) {
    const motivo = objeto(evento.reason);
    claves(motivo, ['text', 'truncated']);
    exigir(
      typeof motivo.text === 'string' &&
        Array.from(motivo.text).length > 0 &&
        Array.from(motivo.text).length <= 1000 &&
        typeof motivo.truncated === 'boolean',
    );
  }
  const cambios = objeto(evento.changes);
  const asignacion = ['departmentId', 'teamId', 'technicianId'];
  const esperados =
    evento.action === 'incident.created'
      ? ['status', 'priority', 'categoryId', 'urbanAssetId', ...asignacion]
      : evento.action === 'incident.status_changed'
        ? ['status']
        : evento.action === 'incident.priority_changed'
          ? ['priority']
          : evento.action === 'incident.images_added'
            ? ['imageIds']
            : [
                ...asignacion,
                ...(Object.hasOwn(cambios, 'status') ? ['status'] : []),
              ];
  claves(cambios, esperados);
  for (const [clave, valor] of Object.entries(cambios)) {
    const par = objeto(valor);
    claves(par, ['before', 'after']);
    exigir(valorCambio(clave, par.before) && valorCambio(clave, par.after));
  }
  return evento;
}
export function validarListado(valor: unknown, limit: number) {
  const listado = objeto(valor);
  claves(listado, [
    'items',
    'limit',
    'nextCursor',
    'coverageStartedAt',
    'consistency',
  ]);
  exigir(
    listado.limit === limit &&
      Array.isArray(listado.items) &&
      listado.items.length <= limit,
  );
  for (const item of listado.items) {
    const fila = objeto(item);
    claves(fila, RESUMEN);
    resumen(fila);
  }
  exigir(
    listado.nextCursor === null ||
      (typeof listado.nextCursor === 'string' &&
        listado.nextCursor.length > 0 &&
        listado.nextCursor.length <= 4096),
  );
  exigir(
    listado.coverageStartedAt === null || instante(listado.coverageStartedAt),
  );
  exigir(listado.consistency === 'eventual');
  return listado;
}
export function validarEstadisticas(
  valor: unknown,
  consulta: ConsultaEstadisticas,
) {
  const resultado = objeto(valor);
  claves(resultado, [
    'total',
    'byAction',
    'series',
    'from',
    'to',
    'granularity',
    'coverageStartedAt',
    'consistency',
  ]);
  exigir(
    resultado.from === consulta.from &&
      resultado.to === consulta.to &&
      resultado.granularity === consulta.granularity,
  );
  exigir(Number.isSafeInteger(resultado.total) && Number(resultado.total) >= 0);
  exigir(
    resultado.consistency === 'eventual' &&
      (resultado.coverageStartedAt === null ||
        instante(resultado.coverageStartedAt)),
  );
  exigir(
    Array.isArray(resultado.byAction) &&
      resultado.byAction.length === 5 &&
      Array.isArray(resultado.series),
  );
  let sumaAcciones = 0n;
  resultado.byAction.forEach((valor, indice) => {
    const fila = objeto(valor);
    claves(fila, ['action', 'count']);
    exigir(
      fila.action === ACCIONES[indice] &&
        Number.isSafeInteger(fila.count) &&
        Number(fila.count) >= 0,
    );
    sumaAcciones += BigInt(Number(fila.count));
  });
  let sumaSerie = 0n;
  let previo = consulta.from + 'T00:00:00.000Z';
  let periodo = new Date(previo);
  if (consulta.granularity === 'week')
    periodo.setUTCDate(periodo.getUTCDate() - ((periodo.getUTCDay() + 6) % 7));
  if (consulta.granularity === 'month') periodo.setUTCDate(1);
  const hasta = limiteExclusivo(consulta.to);
  exigir(resultado.series.length > 0 && resultado.series.length <= 366);
  for (const valor of resultado.series) {
    const fila = objeto(valor);
    claves(fila, ['start', 'end', 'count']);
    const siguiente = new Date(periodo);
    if (consulta.granularity === 'month')
      siguiente.setUTCMonth(siguiente.getUTCMonth() + 1);
    else
      siguiente.setUTCDate(
        siguiente.getUTCDate() + (consulta.granularity === 'week' ? 7 : 1),
      );
    const finEsperado = new Date(
      Math.min(siguiente.getTime(), hasta.getTime()),
    ).toISOString();
    exigir(
      fila.start === previo &&
        fila.end === finEsperado &&
        typeof fila.end === 'string' &&
        Number.isFinite(Date.parse(fila.end)) &&
        Date.parse(fila.end) > Date.parse(previo),
    );
    exigir(Number.isSafeInteger(fila.count) && Number(fila.count) >= 0);
    sumaSerie += BigInt(Number(fila.count));
    previo = fila.end;
    periodo = siguiente;
  }
  exigir(
    previo === limiteExclusivo(consulta.to).toISOString() &&
      sumaSerie === BigInt(Number(resultado.total)) &&
      sumaAcciones === sumaSerie,
  );
  return resultado;
}
