import exec from 'k6/execution';
import {
  BENCHMARK_ENDPOINTS,
  WARMUP_WAIT_S,
  asegurarTokensSetup,
  call,
  descubrirCategoriasSetup,
  descubrirCiudadanoSetup,
  ejecutarWarmup,
  esperarTrasWarmup,
  peticionSetup,
  validateEndpoint,
} from './lib/common.js';
import {
  construirPayloadIncidencia,
  formatoNumero,
  resumenWarmupMarkdown,
} from './lib/metricas.js';

const DATASET_SIZE_RAW = __ENV.DATASET_SIZE;
const DATASET_SIZE =
  DATASET_SIZE_RAW === undefined || DATASET_SIZE_RAW === ''
    ? 0
    : Number(DATASET_SIZE_RAW);
const INDEX_VARIANT = __ENV.INDEX_VARIANT || 'actual';
const PAGE_SIZE = Number(__ENV.PAGE_SIZE || 100);
const VUS = Number(__ENV.VUS || 10);
const DURATION_S = Number(__ENV.DURATION_S || 60);
const GAP_S = Number(__ENV.GAP_S || 5);
const INCLUDE_WRITES = __ENV.INCLUDE_WRITES !== 'false';
const FILTER_STATUS = __ENV.FILTER_STATUS || 'reported';
const FILTER_PRIORITY = __ENV.FILTER_PRIORITY || 'medium';
const BENCHMARK_HOST = __ENV.BENCHMARK_HOST || 'sin-especificar';
const REVISION = __ENV.REVISION || 'sin-especificar';

const hoyUtc = new Date();
const hace90DiasUtc = new Date(hoyUtc.getTime() - 90 * 86_400_000);
const FILTER_TO = __ENV.FILTER_TO || hoyUtc.toISOString().slice(0, 10);
const FILTER_FROM = __ENV.FILTER_FROM || hace90DiasUtc.toISOString().slice(0, 10);

if (DATASET_SIZE !== 0 && (!Number.isSafeInteger(DATASET_SIZE) || DATASET_SIZE < 1)) {
  throw new Error('DATASET_SIZE debe ser un entero positivo (o vacio para usar el tamano actual).');
}
if (!/^[a-zA-Z0-9_-]+$/.test(INDEX_VARIANT)) {
  throw new Error('INDEX_VARIANT solo puede contener letras, numeros, guiones y _.');
}
if (!Number.isInteger(PAGE_SIZE) || PAGE_SIZE < 1 || PAGE_SIZE > 100) {
  throw new Error('PAGE_SIZE debe estar entre 1 y 100.');
}
if (!Number.isInteger(VUS) || VUS < 1) {
  throw new Error('VUS debe ser un entero mayor que cero.');
}
if (!Number.isInteger(DURATION_S) || DURATION_S < 1) {
  throw new Error('DURATION_S debe ser un entero mayor que cero.');
}
if (!Number.isInteger(GAP_S) || GAP_S < 0) {
  throw new Error('GAP_S debe ser un entero igual o mayor que cero.');
}

const endpointIncidencias = BENCHMARK_ENDPOINTS.find((ep) => ep.id === 'incidents');
const endpointMapa = BENCHMARK_ENDPOINTS.find((ep) => ep.id === 'incident_map');
const endpointCrear = BENCHMARK_ENDPOINTS.find((ep) => ep.id === 'incident_create');
if (!endpointIncidencias || !endpointMapa || !endpointCrear) {
  throw new Error('Faltan endpoints base en el catalogo de benchmarks.');
}

validateEndpoint(endpointIncidencias, { permitirAutoLogin: true });
if (INCLUDE_WRITES) {
  validateEndpoint(endpointCrear, { permitirAutoLogin: true });
}

const warmupEndpoint = { id: 'categories', method: 'GET', path: '/categories', rolToken: 'none' };

// Lecturas primero y escritura al final para no alterar el tamano de la BD durante las lecturas.
const operaciones = [
  { id: 'orden_newest', tipo: 'lectura', descripcion: 'Listado global (order=newest)' },
  { id: 'orden_oldest', tipo: 'lectura', descripcion: 'Listado global (order=oldest)' },
  { id: 'paginacion_cursor', tipo: 'lectura', descripcion: 'Pagina siguiente mediante cursor' },
  { id: 'filtro_ciudadano', tipo: 'lectura', descripcion: 'Filtro por civicId (ciudadano k6)' },
  {
    id: 'filtro_estado_fecha',
    tipo: 'lectura',
    descripcion: `Filtro status=${FILTER_STATUS} + from/to`,
  },
  {
    id: 'filtro_prioridad_categoria',
    tipo: 'lectura',
    descripcion: `Filtro priority=${FILTER_PRIORITY} + categoryId`,
  },
  {
    id: 'agregacion_mapa',
    tipo: 'lectura',
    descripcion: 'Agregacion espacial (GET /incidents/map clusters zoom=12)',
  },
  ...(INCLUDE_WRITES
    ? [{ id: 'escritura_incidencia', tipo: 'escritura', descripcion: 'Alta de incidencia (POST /incidents)' }]
    : []),
];

const etiquetaTamano = DATASET_SIZE > 0 ? String(DATASET_SIZE) : 'actual';

function construirRutaListado({ order = 'newest', civicId, cursor, status, from, to, priority, categoryId }) {
  const parametros = [`limit=${PAGE_SIZE}`, `order=${order}`];
  if (civicId) parametros.push(`civicId=${encodeURIComponent(civicId)}`);
  if (cursor) parametros.push(`cursor=${encodeURIComponent(cursor)}`);
  if (status) parametros.push(`status=${encodeURIComponent(status)}`);
  if (from) parametros.push(`from=${encodeURIComponent(from)}`);
  if (to) parametros.push(`to=${encodeURIComponent(to)}`);
  if (priority) parametros.push(`priority=${encodeURIComponent(priority)}`);
  if (categoryId) parametros.push(`categoryId=${encodeURIComponent(categoryId)}`);
  return `/incidents?${parametros.join('&')}`;
}

function etiquetas(operacion) {
  return {
    operation: operacion,
    dataset_size: etiquetaTamano,
    index_variant: INDEX_VARIANT,
    benchmark: 'true',
  };
}

export function setup() {
  const warmup = ejecutarWarmup(warmupEndpoint);

  const tokens = asegurarTokensSetup({
    necesitaAdmin: true,
    necesitaCitizen: INCLUDE_WRITES || !__ENV.FILTER_CIVIC_ID,
  });

  const categoryIds = descubrirCategoriasSetup(warmup.response);
  const civicId = descubrirCiudadanoSetup(tokens.citizenToken);

  const rutaInicial = construirRutaListado({ order: 'newest' });
  const respCursor = peticionSetup('GET', rutaInicial, null, tokens.adminToken, {
    operation: 'preparacion_cursor',
  });
  if (respCursor.status !== 200) {
    throw new Error(
      `No se pudo preparar el cursor global en setup() (HTTP ${respCursor.status}).`,
    );
  }
  const cursor = respCursor.headers['X-Next-Cursor'] || respCursor.headers['x-next-cursor'];
  if (!cursor) {
    throw new Error(
      `No se recibio X-Next-Cursor; asegurate de que la BD tiene mas de ${PAGE_SIZE} incidencias.`,
    );
  }

  esperarTrasWarmup(WARMUP_WAIT_S);

  return {
    adminToken: tokens.adminToken,
    citizenToken: tokens.citizenToken,
    civicId,
    categoryIds,
    categoryIdFiltro: categoryIds[0] || '',
    cursor,
    warmup: {
      method: warmup.method,
      path: warmup.path,
      status: warmup.status,
      durationMs: warmup.durationMs,
      ok: warmup.ok,
      waitSeconds: warmup.waitSeconds,
    },
  };
}

const escenarios = {};
const umbrales = {};

operaciones.forEach((operacion, indice) => {
  escenarios[operacion.id] = {
    executor: 'constant-vus',
    vus: VUS,
    duration: `${DURATION_S}s`,
    startTime: `${indice * (DURATION_S + GAP_S)}s`,
    tags: etiquetas(operacion.id),
  };
  umbrales[`http_req_duration{operation:${operacion.id},benchmark:true}`] = ['max>=0'];
  umbrales[`http_reqs{operation:${operacion.id},benchmark:true}`] = ['count>=0'];
  umbrales[`http_req_failed{operation:${operacion.id},benchmark:true}`] = ['rate>=0'];
});

export const options = {
  scenarios: escenarios,
  thresholds: umbrales,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export default function (datos) {
  const operacion = exec.scenario.name;
  const tags = etiquetas(operacion);

  if (operacion === 'orden_newest') {
    call(endpointIncidencias, tags, undefined, {
      path: construirRutaListado({ order: 'newest' }),
      token: datos.adminToken,
      contexto: datos,
    });
    return;
  }

  if (operacion === 'orden_oldest') {
    call(endpointIncidencias, tags, undefined, {
      path: construirRutaListado({ order: 'oldest' }),
      token: datos.adminToken,
      contexto: datos,
    });
    return;
  }

  if (operacion === 'paginacion_cursor') {
    call(endpointIncidencias, tags, undefined, {
      path: construirRutaListado({ order: 'newest', cursor: datos.cursor }),
      token: datos.adminToken,
      contexto: datos,
    });
    return;
  }

  if (operacion === 'filtro_ciudadano') {
    call(endpointIncidencias, tags, undefined, {
      path: construirRutaListado({ order: 'newest', civicId: datos.civicId }),
      token: datos.adminToken,
      contexto: datos,
    });
    return;
  }

  if (operacion === 'filtro_estado_fecha') {
    call(endpointIncidencias, tags, undefined, {
      path: construirRutaListado({
        order: 'newest',
        status: FILTER_STATUS,
        from: FILTER_FROM,
        to: FILTER_TO,
      }),
      token: datos.adminToken,
      contexto: datos,
    });
    return;
  }

  if (operacion === 'filtro_prioridad_categoria') {
    call(endpointIncidencias, tags, undefined, {
      path: construirRutaListado({
        order: 'newest',
        priority: FILTER_PRIORITY,
        categoryId: datos.categoryIdFiltro || undefined,
      }),
      token: datos.adminToken,
      contexto: datos,
    });
    return;
  }

  if (operacion === 'agregacion_mapa') {
    call(endpointMapa, tags, undefined, {
      token: datos.adminToken,
      contexto: datos,
    });
    return;
  }

  if (operacion === 'escritura_incidencia') {
    const body = construirPayloadIncidencia(
      exec.vu.idInTest * 100000 + exec.vu.iterationInScenario,
      datos.categoryIds,
    );
    call(endpointCrear, tags, body, { contexto: datos });
  }
}

export function handleSummary(data) {
  let salida = `\n## Escalabilidad lectura y escritura (issue #208) - dataset: ${etiquetaTamano} incidencias\n\n`;
  salida += `Variante de indice: \`${INDEX_VARIANT}\`. Equipo: ${BENCHMARK_HOST}. Revision: ${REVISION}.\n`;
  salida += `Configuracion: ${VUS} VUs, ${DURATION_S}s por operacion, pausa ${GAP_S}s, pagina ${PAGE_SIZE}, ventana fecha ${FILTER_FROM}..${FILTER_TO}.\n\n`;
  salida += resumenWarmupMarkdown(data, warmupEndpoint.method, warmupEndpoint.path, WARMUP_WAIT_S);

  salida += '### Resultados por operacion\n\n';
  salida += '| operacion | tipo | consulta | req/s | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | error % |\n';
  salida += '|---|---|---|---:|---:|---:|---:|---:|---:|---:|\n';

  const resultados = operaciones.map((operacion) => {
    const filtro = `{operation:${operacion.id},benchmark:true}`;
    const duracion = data.metrics[`http_req_duration${filtro}`]?.values || {};
    const peticiones = data.metrics[`http_reqs${filtro}`]?.values.count || 0;
    const tasaErrores = data.metrics[`http_req_failed${filtro}`]?.values.rate || 0;
    const errores = Math.round(tasaErrores * peticiones);
    const reqPerSec = peticiones / DURATION_S;

    salida += `| ${operacion.id} | ${operacion.tipo} | ${operacion.descripcion} | `;
    salida += `${reqPerSec.toFixed(1)} | ${formatoNumero(duracion.med)} | `;
    salida += `${formatoNumero(duracion['p(95)'])} | ${formatoNumero(duracion['p(99)'])} | `;
    salida += `${peticiones} | ${errores} | ${(tasaErrores * 100).toFixed(2)}% |\n`;

    return {
      ...operacion,
      p50: duracion.med,
      p95: duracion['p(95)'],
      p99: duracion['p(99)'],
      reqPerSec,
      peticiones,
      errores,
    };
  });

  const lecturasSanas = resultados.filter(
    (r) => r.tipo === 'lectura' && r.peticiones > 0 && r.errores === 0 && Number.isFinite(r.p95),
  );
  const escritura = resultados.find((r) => r.tipo === 'escritura');

  salida += '\n### Comparativa lectura vs escritura\n\n';
  if (lecturasSanas.length > 0) {
    const lecturaMasLenta = [...lecturasSanas].sort((a, b) => b.p95 - a.p95)[0];
    const lecturaMasRapida = [...lecturasSanas].sort((a, b) => a.p95 - b.p95)[0];
    salida += `- Lectura mas rapida (p95): \`${lecturaMasRapida.id}\` (${formatoNumero(lecturaMasRapida.p95)} ms, ${lecturaMasRapida.reqPerSec.toFixed(1)} req/s)\n`;
    salida += `- Lectura mas costosa (p95): \`${lecturaMasLenta.id}\` (${formatoNumero(lecturaMasLenta.p95)} ms, ${lecturaMasLenta.reqPerSec.toFixed(1)} req/s)\n`;
  }
  if (escritura) {
    salida += `- Escritura \`POST /incidents\`: p95 ${formatoNumero(escritura.p95)} ms, ${escritura.reqPerSec.toFixed(1)} req/s (${escritura.errores} errores)\n`;
  }
  salida += '- La escritura se ejecuta al final para no alterar la cardinalidad durante las lecturas.\n';
  salida += '- Para medir el impacto de indices en PostgreSQL, compara `INDEX_VARIANT=sin_indices` frente a `INDEX_VARIANT=con_indices` usando `perf/sql/indices-experimento-crear.sql` y `indices-experimento-eliminar.sql`.\n';

  const nombre = `scale_${etiquetaTamano}_${INDEX_VARIANT}`;
  return {
    stdout: salida,
    [`${nombre}.md`]: salida,
    [`${nombre}.json`]: JSON.stringify(data, null, 2),
  };
}
