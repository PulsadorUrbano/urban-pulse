import exec from 'k6/execution';
import { ENDPOINTS, call, validateEndpoint } from './lib/common.js';
import { evaluarRecuperacion } from './lib/evaluar-recuperacion.js';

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

if (!['create', 'map', 'mixed'].includes(MODE)) {
  throw new Error('MODE debe ser create, map o mixed.');
}
if (!Number.isFinite(SLO_P95) || SLO_P95 <= 0) {
  throw new Error('SLO_P95 debe ser un número mayor que cero.');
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
const fases = ['normal', 'pico', 'recuperacion'];
const duracionPico = SURGE_S + PEAK_S + FALL_S;
const duracionTotal = NORMAL_S + duracionPico + RECOVERY_S;

const endpointMapa = ENDPOINTS.find((endpoint) => endpoint.id === 'incident_map');
if (!endpointMapa) {
  throw new Error('No se encuentra GET /incidents/map en el catálogo de pruebas.');
}

const endpointCreate = {
  id: 'create_incident',
  method: 'POST',
  path: '/incidents',
  requiereToken: true,
};
const endpointMap = {
  ...endpointMapa,
  path: endpointMapa.path.replace(/([?&])limit=\d+/, `$1limit=${MAP_LIMIT}`),
};

if (ops.includes('create')) validateEndpoint(endpointCreate);
if (ops.includes('map')) validateEndpoint(endpointMap);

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
    tags: { op },
  };
  umbrales[`dropped_iterations{scenario:${op}}`] = ['count>=0'];

  fases.forEach((fase) => {
    const filtro = `{op:${op},phase:${fase}}`;
    const faseInformativa = fase === 'pico';
    umbrales[`http_req_duration${filtro}`] = faseInformativa
      ? ['max>=0']
      : [`p(95)<${SLO_P95}`];
    umbrales[`http_req_failed${filtro}`] = faseInformativa
      ? ['rate>=0']
      : [`rate<${SLO_ERR}`];
    umbrales[`http_reqs${filtro}`] = ['count>=0'];
  });
});

export const options = {
  scenarios: escenarios,
  thresholds: umbrales,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

function faseActual() {
  const segundos = exec.instance.currentTestRunDuration / 1000;
  if (segundos < NORMAL_S) return 'normal';
  if (segundos < NORMAL_S + duracionPico) return 'pico';
  return 'recuperacion';
}

function coordenadas() {
  return {
    latitude: 36.68 + Math.random() * 0.08,
    longitude: -4.48 + Math.random() * 0.12,
  };
}

const TITULOS = [
  'Alcantarilla obstruida',
  'Inundacion en la via',
  'Problema de trafico',
];

export function createIncident() {
  const ubicacion = coordenadas();
  const body = {
    title: TITULOS[Math.floor(Math.random() * TITULOS.length)],
    description: 'Incidencia de prueba de carga k6.',
    ...ubicacion,
  };
  call(endpointCreate, { op: 'create', phase: faseActual() }, body);
}

export function readMap() {
  call(endpointMap, { op: 'map', phase: faseActual() });
}

const formato = (valor) =>
  Number.isFinite(valor) ? valor.toFixed(1) : '-';
const metricas = (data, nombre, op, fase) =>
  data.metrics[`${nombre}{op:${op},phase:${fase}}`]?.values || {};
const duracionesFase = {
  normal: NORMAL_S,
  pico: duracionPico,
  recuperacion: RECOVERY_S,
};

export function handleSummary(data) {
  let salida = `\n## Prueba de pico · modo ${MODE} · factor x${FACTOR}\n\n`;
  salida += `SLO: p95 < ${SLO_P95} ms; errores < ${(SLO_ERR * 100).toFixed(2)} %. `;
  salida += `Tasas base: creación ${BASE.create} req/s, lectura ${BASE.map} req/s. `;
  salida += `Fases: normal ${NORMAL_S}s, subida ${SURGE_S}s, pico ${PEAK_S}s, `;
  salida += `bajada ${FALL_S}s, recuperación ${RECOVERY_S}s. Total ${duracionTotal}s.\n\n`;
  salida += `Lectura evaluada: GET ${endpointMap.path}, consulta geoespacial de /incidents/map con bbox y zoom.\n\n`;
  salida += '| operación | fase | req/s | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | error % |\n';
  salida += '|---|---|---:|---:|---:|---:|---:|---:|---:|\n';

  const estadisticas = {};
  ops.forEach((op) => {
    fases.forEach((fase) => {
      const duracion = metricas(data, 'http_req_duration', op, fase);
      const peticiones = metricas(data, 'http_reqs', op, fase).count || 0;
      const tasaErroresMedida = metricas(
        data,
        'http_req_failed',
        op,
        fase,
      ).rate;
      const tasaErrores = Number.isFinite(tasaErroresMedida)
        ? tasaErroresMedida
        : 0;
      const porcentajeErrores = Math.round(tasaErrores * peticiones);
      estadisticas[`${op}:${fase}`] = {
        p95: duracion['p(95)'],
        tasaErrores: tasaErroresMedida,
      };
      salida += `| ${op} | ${fase} | ${(peticiones / duracionesFase[fase]).toFixed(1)} | `;
      salida += `${formato(duracion.med)} | ${formato(duracion['p(95)'])} | `;
      salida += `${formato(duracion['p(99)'])} | ${peticiones} | ${porcentajeErrores} | `;
      salida += `${(tasaErrores * 100).toFixed(2)}% |\n`;
    });
  });

  salida += '\n### Impacto y recuperación\n\n';
  salida += '| operación | p95 pico / normal | p95 recuperación / normal | iteraciones descartadas | ¿recupera? |\n';
  salida += '|---|---:|---:|---:|:--:|\n';
  ops.forEach((op) => {
    const normal = estadisticas[`${op}:normal`];
    const pico = estadisticas[`${op}:pico`];
    const recuperacion = estadisticas[`${op}:recuperacion`];
    const descartadas =
      data.metrics[`dropped_iterations{scenario:${op}}`]?.values.count || 0;
    const evaluacion = evaluarRecuperacion(
      normal,
      recuperacion,
      SLO_P95,
      SLO_ERR,
    );
    const puedeComparar = evaluacion.puedeComparar;
    const recupera = evaluacion.recuperada;
    const ratioPico =
      puedeComparar && Number.isFinite(pico.p95)
        ? `${(pico.p95 / normal.p95).toFixed(1)}x`
        : '-';
    const ratioRecuperacion = puedeComparar
      ? `${(recuperacion.p95 / normal.p95).toFixed(1)}x`
      : '-';
    salida += `| ${op} | ${ratioPico} | ${ratioRecuperacion} | ${descartadas} | ${recupera ? 'Sí' : 'No'} |\n`;
  });
  salida += `\nSe considera recuperado si la fase normal cumple p95 < ${SLO_P95} ms y errores < ${(SLO_ERR * 100).toFixed(2)} %, la recuperación también cumple ambos SLO y su p95 vuelve a ≤ 1.2x la fase normal.\n`;
  salida += 'Las incidencias creadas durante la prueba quedan persistidas; no se eliminan automáticamente.\n';

  return {
    stdout: salida,
    [`spike_${MODE}.md`]: salida,
    [`spike_${MODE}.json`]: JSON.stringify(data, null, 2),
  };
}
