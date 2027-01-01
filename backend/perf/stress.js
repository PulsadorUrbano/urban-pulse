import exec from 'k6/execution';
import {
  BENCHMARK_ENDPOINTS,
  WARMUP_WAIT_S,
  asegurarTokensSetup,
  call,
  descubrirCategoriasSetup,
  ejecutarWarmup,
  esperarTrasWarmup,
  validateEndpoint,
} from './lib/common.js';
import { evaluarRecuperacion } from './lib/evaluar-recuperacion.js';
import {
  construirPayloadIncidencia,
  formatoNumero,
  resumenWarmupMarkdown,
} from './lib/metricas.js';

const MODE = __ENV.MODE || 'mixed';
const SLO_P95 = Number(__ENV.SLO_P95 || 500);
const SLO_ERR = Number(__ENV.SLO_ERR || 0.01);
const FACTOR = Number(__ENV.FACTOR || 10);
const BASE = {
  create: Number(__ENV.BASE_CREATE || 4),
  map: Number(__ENV.BASE_MAP || 20),
};

const NORMAL_S = Number(__ENV.NORMAL_S || 120);
const SURGE_S = Number(__ENV.SURGE_S || 10);
const PEAK_S = Number(__ENV.PEAK_S || 120);
const FALL_S = Number(__ENV.FALL_S || 10);
const RECOVERY_S = Number(__ENV.RECOVERY_S || 180);
const PREALLOCATED_VUS = Number(__ENV.PREALLOCATED_VUS || 100);
const MAX_VUS = Number(__ENV.MAX_VUS || 1000);
const MAP_LIMIT = Number(__ENV.MAP_LIMIT || 100);
const BENCHMARK_HOST = __ENV.BENCHMARK_HOST || 'sin-especificar';
const REVISION = __ENV.REVISION || 'sin-especificar';

if (!['create', 'map', 'mixed'].includes(MODE)) {
  throw new Error('MODE debe ser create, map o mixed.');
}
if (!Number.isFinite(SLO_P95) || SLO_P95 <= 0) {
  throw new Error('SLO_P95 debe ser un numero mayor que cero.');
}
if (!Number.isFinite(SLO_ERR) || SLO_ERR < 0 || SLO_ERR > 1) {
  throw new Error('SLO_ERR debe estar entre 0 y 1.');
}
if (!Number.isInteger(FACTOR) || FACTOR < 1) {
  throw new Error('FACTOR debe ser un entero mayor o igual que uno.');
}
if (Object.values(BASE).some((tasa) => !Number.isInteger(tasa) || tasa < 1)) {
  throw new Error('BASE_CREATE y BASE_MAP deben ser enteros positivos.');
}
if (
  [NORMAL_S, SURGE_S, PEAK_S, FALL_S, RECOVERY_S].some(
    (duracion) => !Number.isInteger(duracion) || duracion < 1,
  )
) {
  throw new Error('Las duraciones de fase deben ser enteros positivos.');
}
if (
  !Number.isInteger(PREALLOCATED_VUS) ||
  PREALLOCATED_VUS < 1 ||
  !Number.isInteger(MAX_VUS) ||
  MAX_VUS < PREALLOCATED_VUS
) {
  throw new Error('MAX_VUS debe ser un entero igual o mayor que PREALLOCATED_VUS.');
}
if (!Number.isInteger(MAP_LIMIT) || MAP_LIMIT < 1 || MAP_LIMIT > 1000) {
  throw new Error('MAP_LIMIT debe estar entre 1 y 1000.');
}

const ops = MODE === 'mixed' ? ['create', 'map'] : [MODE];
const fases = ['normal', 'subida', 'pico', 'bajada', 'recuperacion'];
const duracionesFase = {
  normal: NORMAL_S,
  subida: SURGE_S,
  pico: PEAK_S,
  bajada: FALL_S,
  recuperacion: RECOVERY_S,
};
const duracionTotal = NORMAL_S + SURGE_S + PEAK_S + FALL_S + RECOVERY_S;

const endpointMapaBase = BENCHMARK_ENDPOINTS.find((endpoint) => endpoint.id === 'incident_map');
const endpointCreate = BENCHMARK_ENDPOINTS.find((endpoint) => endpoint.id === 'incident_create');
if (!endpointMapaBase || !endpointCreate) {
  throw new Error('Faltan endpoints incident_map o incident_create en el catalogo.');
}

const endpointMap = {
  ...endpointMapaBase,
  path: endpointMapaBase.path.replace(/([?&])limit=\d+/, `$1limit=${MAP_LIMIT}`),
};
const warmupEndpoint = { id: 'categories', method: 'GET', path: '/categories', rolToken: 'none' };

if (ops.includes('create')) validateEndpoint(endpointCreate, { permitirAutoLogin: true });
if (ops.includes('map')) validateEndpoint(endpointMap, { permitirAutoLogin: true });

const etapas = [
  { target: (op) => BASE[op], duration: NORMAL_S },
  { target: (op) => BASE[op] * FACTOR, duration: SURGE_S },
  { target: (op) => BASE[op] * FACTOR, duration: PEAK_S },
  { target: (op) => BASE[op], duration: FALL_S },
  { target: (op) => BASE[op], duration: RECOVERY_S },
];

const escenarios = {};
const umbrales = {};

ops.forEach((op) => {
  escenarios[op] = {
    executor: 'ramping-arrival-rate',
    exec: op === 'create' ? 'createIncident' : 'readMap',
    startRate: BASE[op],
    timeUnit: '1s',
    preAllocatedVUs: PREALLOCATED_VUS,
    maxVUs: MAX_VUS,
    stages: etapas.map((etapa) => ({
      target: etapa.target(op),
      duration: `${etapa.duration}s`,
    })),
    tags: { op, benchmark: 'true' },
  };
  umbrales[`dropped_iterations{scenario:${op}}`] = ['count>=0'];

  fases.forEach((fase) => {
    const filtro = `{op:${op},phase:${fase},benchmark:true}`;
    const faseConSlo = fase === 'normal' || fase === 'recuperacion';
    umbrales[`http_req_duration${filtro}`] = faseConSlo
      ? [`p(95)<${SLO_P95}`]
      : ['max>=0'];
    umbrales[`http_req_failed${filtro}`] = faseConSlo
      ? [`rate<${SLO_ERR}`]
      : ['rate>=0'];
    umbrales[`http_reqs${filtro}`] = ['count>=0'];
  });
});

export const options = {
  scenarios: escenarios,
  thresholds: umbrales,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  const warmup = ejecutarWarmup(warmupEndpoint);
  const tokens = asegurarTokensSetup({
    necesitaAdmin: false,
    necesitaCitizen: ops.includes('create') || !__ENV.ADMIN_TOKEN,
  });
  const categoryIds = ops.includes('create')
    ? descubrirCategoriasSetup(warmup.response)
    : [];

  esperarTrasWarmup(WARMUP_WAIT_S);

  return {
    adminToken: tokens.adminToken,
    citizenToken: tokens.citizenToken,
    categoryIds,
    startedAtMs: Date.now(),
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

function faseActual(startedAtMs) {
  const segundos = Math.max(0, (Date.now() - startedAtMs) / 1000);
  if (segundos < NORMAL_S) return 'normal';
  if (segundos < NORMAL_S + SURGE_S) return 'subida';
  if (segundos < NORMAL_S + SURGE_S + PEAK_S) return 'pico';
  if (segundos < NORMAL_S + SURGE_S + PEAK_S + FALL_S) return 'bajada';
  return 'recuperacion';
}

export function createIncident(datosPreparacion) {
  const body = construirPayloadIncidencia(
    exec.vu.idInTest * 100000 + exec.vu.iterationInScenario,
    datosPreparacion.categoryIds,
  );
  call(
    endpointCreate,
    { op: 'create', phase: faseActual(datosPreparacion.startedAtMs) },
    body,
    { contexto: datosPreparacion },
  );
}

export function readMap(datosPreparacion) {
  call(
    endpointMap,
    { op: 'map', phase: faseActual(datosPreparacion.startedAtMs) },
    undefined,
    { contexto: datosPreparacion },
  );
}

const metricasFase = (data, nombre, op, fase) =>
  data.metrics[`${nombre}{op:${op},phase:${fase},benchmark:true}`]?.values || {};

export function handleSummary(data) {
  let salida = `\n## Simulacion de pico de incidencias (issue #207) - modo ${MODE} - factor x${FACTOR}\n\n`;
  salida += `SLO: p95 < ${SLO_P95} ms; errores < ${(SLO_ERR * 100).toFixed(2)} %. `;
  salida += `Equipo: ${BENCHMARK_HOST}. Revision: ${REVISION}.\n`;
  salida += `Tasas base: creacion ${BASE.create} req/s, lectura mapa ${BASE.map} req/s. `;
  salida += `Fases: normal ${NORMAL_S}s, subida ${SURGE_S}s, pico sostenido ${PEAK_S}s, `;
  salida += `bajada ${FALL_S}s, recuperacion ${RECOVERY_S}s. Total ${duracionTotal}s.\n`;
  salida += `Lectura evaluada: \`GET ${endpointMap.path}\`. Escritura evaluada: \`POST /incidents\` (sin subidas S3).\n\n`;
  salida += resumenWarmupMarkdown(data, warmupEndpoint.method, warmupEndpoint.path, WARMUP_WAIT_S);

  salida += '### Metricas por fase (pico sostenido separado de subida y bajada)\n\n';
  salida += '| operacion | fase | req/s | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | error % |\n';
  salida += '|---|---|---:|---:|---:|---:|---:|---:|---:|\n';

  const estadisticas = {};
  ops.forEach((op) => {
    fases.forEach((fase) => {
      const duracion = metricasFase(data, 'http_req_duration', op, fase);
      const peticiones = metricasFase(data, 'http_reqs', op, fase).count || 0;
      const tasaErroresMedida = metricasFase(data, 'http_req_failed', op, fase).rate;
      const tasaErrores = Number.isFinite(tasaErroresMedida) ? tasaErroresMedida : 0;
      const errores = Math.round(tasaErrores * peticiones);
      estadisticas[`${op}:${fase}`] = {
        p95: duracion['p(95)'],
        tasaErrores: tasaErroresMedida,
      };
      salida += `| ${op} | ${fase} | ${(peticiones / duracionesFase[fase]).toFixed(1)} | `;
      salida += `${formatoNumero(duracion.med)} | ${formatoNumero(duracion['p(95)'])} | `;
      salida += `${formatoNumero(duracion['p(99)'])} | ${peticiones} | ${errores} | `;
      salida += `${(tasaErrores * 100).toFixed(2)}% |\n`;
    });
  });

  salida += '\n### Impacto del pico sostenido y recuperacion\n\n';
  salida += '| operacion | p95 pico / normal | p95 recuperacion / normal | iteraciones descartadas | recupera |\n';
  salida += '|---|---:|---:|---:|:--:|\n';
  ops.forEach((op) => {
    const normal = estadisticas[`${op}:normal`];
    const pico = estadisticas[`${op}:pico`];
    const recuperacion = estadisticas[`${op}:recuperacion`];
    const descartadas = data.metrics[`dropped_iterations{scenario:${op}}`]?.values.count || 0;
    const evaluacion = evaluarRecuperacion(normal, recuperacion, SLO_P95, SLO_ERR);
    const ratioPico =
      evaluacion.puedeComparar && Number.isFinite(pico.p95)
        ? `${(pico.p95 / normal.p95).toFixed(1)}x`
        : '-';
    const ratioRecuperacion = evaluacion.puedeComparar
      ? `${(recuperacion.p95 / normal.p95).toFixed(1)}x`
      : '-';
    salida += `| ${op} | ${ratioPico} | ${ratioRecuperacion} | ${descartadas} | ${evaluacion.recuperada ? 'Si' : 'No'} |\n`;
  });

  salida += `\nSe considera recuperado si la fase normal cumple p95 < ${SLO_P95} ms y errores < ${(SLO_ERR * 100).toFixed(2)} %, la recuperacion cumple ambos SLO y su p95 vuelve a <= 1.2x la fase normal.\n`;
  salida += 'Las incidencias creadas durante la prueba permanecen persistidas en la BD de pruebas.\n';

  return {
    stdout: salida,
    [`spike_${MODE}.md`]: salida,
    [`spike_${MODE}.json`]: JSON.stringify(data, null, 2),
  };
}
