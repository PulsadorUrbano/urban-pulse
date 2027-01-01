import exec from 'k6/execution';
import {
  BENCHMARK_ENDPOINTS,
  WARMUP_WAIT_S,
  asegurarTokensSetup,
  callBenchmarkEndpoint,
  descubrirCategoriasSetup,
  descubrirIncidenciaSetup,
  ejecutarWarmup,
  esperarTrasWarmup,
  resolverToken,
  validateEndpoint,
} from './lib/common.js';
import {
  evaluarSaturacion,
  formatoNumero,
  resumenWarmupMarkdown,
} from './lib/metricas.js';

function parsearListaEnteros(valor, nombre) {
  const lista = String(valor)
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => !Number.isNaN(item));
  if (lista.length === 0 || lista.some((n) => !Number.isInteger(n) || n < 1)) {
    throw new Error(`${nombre} debe ser una lista de enteros positivos separados por coma.`);
  }
  return lista;
}

const ID_ENDPOINT = __ENV.ENDPOINT || 'incidents';
const MODO = __ENV.MODE || 'steps';
const SLO_P95 = __ENV.SLO_P95 === undefined ? 500 : Number(__ENV.SLO_P95);
const SLO_ERR = __ENV.SLO_ERR === undefined ? 0.01 : Number(__ENV.SLO_ERR);
const BENCHMARK_HOST = __ENV.BENCHMARK_HOST || 'sin-especificar';
const REVISION = __ENV.REVISION || 'sin-especificar';

const NIVELES_VUS = parsearListaEnteros(__ENV.VUS_STEPS || '10,25,50,100', 'VUS_STEPS');
const DURACION_NIVEL_S = __ENV.DURATION_S === undefined ? 120 : Number(__ENV.DURATION_S);
const PAUSA_NIVELES_S = __ENV.GAP_S === undefined ? 10 : Number(__ENV.GAP_S);

const TASAS_CONSTANTES = __ENV.RATES
  ? parsearListaEnteros(__ENV.RATES, 'RATES')
  : parsearListaEnteros(__ENV.RATE === undefined ? '50' : __ENV.RATE, 'RATE');

const TASA_INICIAL_RAMPING =
  __ENV.START_RATE === undefined ? 10 : Number(__ENV.START_RATE);
const DURACION_ETAPA_RAMPING_S =
  __ENV.STAGE_DURATION_S === undefined ? 60 : Number(__ENV.STAGE_DURATION_S);
const OBJETIVOS_RAMPING = parsearListaEnteros(
  __ENV.RAMP_STAGES || '25,50,100,150,200,300,400,500',
  'RAMP_STAGES',
);
const ABORTAR_EN_FALLO = __ENV.ABORT_ON_FAIL !== 'false';
const DELAY_ABORT_EVAL = __ENV.DELAY_ABORT_EVAL || '20s';

const endpoint = BENCHMARK_ENDPOINTS.find((item) => item.id === ID_ENDPOINT);
if (!endpoint) {
  throw new Error(
    `ENDPOINT debe ser uno de: ${BENCHMARK_ENDPOINTS.map((item) => item.id).join(', ')}.`,
  );
}
validateEndpoint(endpoint, { permitirAutoLogin: true });

if (!['steps', 'constant', 'ramping'].includes(MODO)) {
  throw new Error('MODE debe ser steps, constant o ramping.');
}
if (!Number.isFinite(SLO_P95) || SLO_P95 <= 0) {
  throw new Error('SLO_P95 debe ser un numero mayor que cero.');
}
if (!Number.isFinite(SLO_ERR) || SLO_ERR < 0 || SLO_ERR > 1) {
  throw new Error('SLO_ERR debe estar entre 0 y 1.');
}
if (!Number.isInteger(DURACION_NIVEL_S) || DURACION_NIVEL_S < 1) {
  throw new Error('DURATION_S debe ser un entero mayor que cero.');
}
if (!Number.isInteger(PAUSA_NIVELES_S) || PAUSA_NIVELES_S < 0) {
  throw new Error('GAP_S debe ser un entero igual o mayor que cero.');
}
if (!Number.isInteger(TASA_INICIAL_RAMPING) || TASA_INICIAL_RAMPING < 1) {
  throw new Error('START_RATE debe ser un entero mayor que cero.');
}
if (!Number.isInteger(DURACION_ETAPA_RAMPING_S) || DURACION_ETAPA_RAMPING_S < 1) {
  throw new Error('STAGE_DURATION_S debe ser un entero mayor que cero.');
}

const tasaMaximaObjetivo =
  MODO === 'constant'
    ? Math.max(...TASAS_CONSTANTES)
    : MODO === 'ramping'
      ? Math.max(TASA_INICIAL_RAMPING, ...OBJETIVOS_RAMPING)
      : Math.max(...NIVELES_VUS);

const PREALLOCATED_VUS =
  __ENV.PREALLOCATED_VUS === undefined
    ? Math.max(50, Math.min(200, tasaMaximaObjetivo))
    : Number(__ENV.PREALLOCATED_VUS);
const MAX_VUS =
  __ENV.MAX_VUS === undefined
    ? Math.max(400, tasaMaximaObjetivo * 3)
    : Number(__ENV.MAX_VUS);

if (
  !Number.isInteger(PREALLOCATED_VUS) ||
  PREALLOCATED_VUS < 1 ||
  !Number.isInteger(MAX_VUS) ||
  MAX_VUS < PREALLOCATED_VUS
) {
  throw new Error('MAX_VUS debe ser un entero igual o mayor que PREALLOCATED_VUS.');
}

// Warmup sin mutar datos: si es GET directo y ya hay token (o es publico), usa ese endpoint;
// en otro caso usa GET /categories para calentar NestJS + PostgreSQL.
const warmupDirecto =
  endpoint.method === 'GET' &&
  !endpoint.requiereIncidencia &&
  (!endpoint.requiereToken || Boolean(resolverToken(endpoint)));
const warmupEndpoint = warmupDirecto
  ? endpoint
  : { id: 'categories', method: 'GET', path: '/categories', rolToken: 'none' };

const escenarios = {};
const umbrales = {};

if (MODO === 'steps') {
  NIVELES_VUS.forEach((vus, index) => {
    const level = String(vus);
    escenarios[`vus_${level}`] = {
      executor: 'constant-vus',
      vus,
      duration: `${DURACION_NIVEL_S}s`,
      startTime: `${index * (DURACION_NIVEL_S + PAUSA_NIVELES_S)}s`,
      tags: { level, benchmark: 'true' },
    };
    umbrales[`http_req_duration{level:${level},benchmark:true}`] = [`p(95)<${SLO_P95}`];
    umbrales[`http_req_failed{level:${level},benchmark:true}`] = [`rate<${SLO_ERR}`];
    umbrales[`http_reqs{level:${level},benchmark:true}`] = ['count>=0'];
  });
} else if (MODO === 'constant') {
  TASAS_CONSTANTES.forEach((tasa, index) => {
    const etiqueta = String(tasa);
    const nombreEscenario =
      TASAS_CONSTANTES.length === 1 ? 'constant_rate' : `rate_${etiqueta}`;
    escenarios[nombreEscenario] = {
      executor: 'constant-arrival-rate',
      rate: tasa,
      timeUnit: '1s',
      duration: `${DURACION_NIVEL_S}s`,
      startTime: `${index * (DURACION_NIVEL_S + PAUSA_NIVELES_S)}s`,
      preAllocatedVUs: PREALLOCATED_VUS,
      maxVUs: MAX_VUS,
      tags: { rate_level: etiqueta, benchmark: 'true' },
    };
    umbrales[`http_req_duration{rate_level:${etiqueta},benchmark:true}`] = [`p(95)<${SLO_P95}`];
    umbrales[`http_req_failed{rate_level:${etiqueta},benchmark:true}`] = [`rate<${SLO_ERR}`];
    umbrales[`http_reqs{rate_level:${etiqueta},benchmark:true}`] = ['count>=0'];
    umbrales[`dropped_iterations{scenario:${nombreEscenario}}`] = ['count==0'];
  });
} else {
  escenarios.ramp_rate = {
    executor: 'ramping-arrival-rate',
    startRate: TASA_INICIAL_RAMPING,
    timeUnit: '1s',
    preAllocatedVUs: PREALLOCATED_VUS,
    maxVUs: MAX_VUS,
    stages: OBJETIVOS_RAMPING.map((target) => ({
      target,
      duration: `${DURACION_ETAPA_RAMPING_S}s`,
    })),
    tags: { benchmark: 'true' },
  };
  umbrales['http_req_duration{benchmark:true}'] = [
    {
      threshold: `p(95)<${SLO_P95}`,
      abortOnFail: ABORTAR_EN_FALLO,
      delayAbortEval: DELAY_ABORT_EVAL,
    },
  ];
  umbrales['http_req_failed{benchmark:true}'] = [
    {
      threshold: `rate<${SLO_ERR}`,
      abortOnFail: ABORTAR_EN_FALLO,
      delayAbortEval: DELAY_ABORT_EVAL,
    },
  ];
  umbrales['dropped_iterations{scenario:ramp_rate}'] = ['count>=0'];

  OBJETIVOS_RAMPING.forEach((target, indice) => {
    const etapa = `s${indice + 1}_${target}rps`;
    umbrales[`http_req_duration{stage:${etapa},benchmark:true}`] = ['max>=0'];
    umbrales[`http_req_failed{stage:${etapa},benchmark:true}`] = ['rate>=0'];
    umbrales[`http_reqs{stage:${etapa},benchmark:true}`] = ['count>=0'];
  });
}

export const options = {
  scenarios: escenarios,
  thresholds: umbrales,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  const warmup = ejecutarWarmup(warmupEndpoint);

  const necesitaAdmin = endpoint.rolToken === 'admin';
  const necesitaCitizen = endpoint.rolToken === 'citizen';
  const tokens = asegurarTokensSetup({ necesitaAdmin, necesitaCitizen });

  let categoryIds = [];
  if (endpoint.id === 'incident_create') {
    categoryIds = descubrirCategoriasSetup(
      warmupEndpoint.id === 'categories' ? warmup.response : null,
    );
  }

  let incidentId = __ENV.INCIDENT_ID || '';
  if (endpoint.requiereIncidencia && !incidentId) {
    incidentId = descubrirIncidenciaSetup(tokens.adminToken);
  }

  esperarTrasWarmup(WARMUP_WAIT_S);

  return {
    adminToken: tokens.adminToken,
    citizenToken: tokens.citizenToken,
    categoryIds,
    incidentId,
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

function etiquetaEtapaRamping(startedAtMs) {
  const segundos = Math.max(0, (Date.now() - startedAtMs) / 1000);
  const indice = Math.min(
    OBJETIVOS_RAMPING.length - 1,
    Math.floor(segundos / DURACION_ETAPA_RAMPING_S),
  );
  return `s${indice + 1}_${OBJETIVOS_RAMPING[indice]}rps`;
}

export default function (datosPreparacion) {
  const extraTags =
    MODO === 'ramping'
      ? { stage: etiquetaEtapaRamping(datosPreparacion.startedAtMs) }
      : {};

  callBenchmarkEndpoint(
    endpoint,
    datosPreparacion,
    extraTags,
    exec.vu.idInTest,
    exec.vu.iterationInScenario,
  );
}

export function handleSummary(data) {
  let salida = `\n## Saturacion y capacidad: ${endpoint.method} ${endpoint.path} - modo ${MODO}\n\n`;
  salida += `SLO: p95 < ${SLO_P95} ms; errores < ${(SLO_ERR * 100).toFixed(2)} %. `;
  salida += `Equipo: ${BENCHMARK_HOST}. Revision: ${REVISION}.\n\n`;
  salida += resumenWarmupMarkdown(data, warmupEndpoint.method, warmupEndpoint.path, WARMUP_WAIT_S);

  let filas = [];

  if (MODO === 'steps') {
    filas = NIVELES_VUS.map((vus) => {
      const filtro = `{level:${vus},benchmark:true}`;
      const duracion = data.metrics[`http_req_duration${filtro}`]?.values || {};
      const peticiones = data.metrics[`http_reqs${filtro}`]?.values.count || 0;
      const tasaErrores = data.metrics[`http_req_failed${filtro}`]?.values.rate;
      const errores = Number.isFinite(tasaErrores) ? Math.round(tasaErrores * peticiones) : 0;
      return {
        etiqueta: `${vus} VUs`,
        carga: vus,
        reqPerSec: peticiones / DURACION_NIVEL_S,
        p50: duracion.med,
        p95: duracion['p(95)'],
        p99: duracion['p(99)'],
        peticiones,
        errores,
        tasaErrores,
        descartadas: 0,
      };
    });
  } else if (MODO === 'constant') {
    filas = TASAS_CONSTANTES.map((tasa) => {
      const nombreEscenario =
        TASAS_CONSTANTES.length === 1 ? 'constant_rate' : `rate_${tasa}`;
      const filtro = `{rate_level:${tasa},benchmark:true}`;
      const duracion = data.metrics[`http_req_duration${filtro}`]?.values || {};
      const peticiones = data.metrics[`http_reqs${filtro}`]?.values.count || 0;
      const tasaErrores = data.metrics[`http_req_failed${filtro}`]?.values.rate;
      const errores = Number.isFinite(tasaErrores) ? Math.round(tasaErrores * peticiones) : 0;
      const descartadas =
        data.metrics[`dropped_iterations{scenario:${nombreEscenario}}`]?.values.count || 0;
      return {
        etiqueta: `${tasa} req/s`,
        carga: tasa,
        reqPerSec: peticiones / DURACION_NIVEL_S,
        p50: duracion.med,
        p95: duracion['p(95)'],
        p99: duracion['p(99)'],
        peticiones,
        errores,
        tasaErrores,
        descartadas,
      };
    });
  } else {
    let tasaAnterior = TASA_INICIAL_RAMPING;
    filas = OBJETIVOS_RAMPING.map((target, indice) => {
      const etapa = `s${indice + 1}_${target}rps`;
      const filtro = `{stage:${etapa},benchmark:true}`;
      const duracion = data.metrics[`http_req_duration${filtro}`]?.values || {};
      const peticiones = data.metrics[`http_reqs${filtro}`]?.values.count || 0;
      const tasaErrores = data.metrics[`http_req_failed${filtro}`]?.values.rate;
      const errores = Number.isFinite(tasaErrores) ? Math.round(tasaErrores * peticiones) : 0;
      const etiqueta = `${tasaAnterior}->${target} req/s`;
      tasaAnterior = target;
      return {
        etiqueta,
        carga: target,
        reqPerSec: peticiones / DURACION_ETAPA_RAMPING_S,
        p50: duracion.med,
        p95: duracion['p(95)'],
        p99: duracion['p(99)'],
        peticiones,
        errores,
        tasaErrores,
        descartadas: 0,
      };
    });
  }

  const evaluacion = evaluarSaturacion(filas, SLO_P95, SLO_ERR);

  if (MODO === 'steps') {
    salida += '| Nivel | req/s | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | error % | degradacion | cumple SLO |\n';
    salida += '|---|---:|---:|---:|---:|---:|---:|---:|:--:|:--:|\n';
    evaluacion.filasEvaluadas.forEach((f) => {
      const errPct = Number.isFinite(f.tasaErrores) ? `${(f.tasaErrores * 100).toFixed(2)}%` : '-';
      salida += `| ${f.etiqueta} | ${f.reqPerSec.toFixed(1)} | ${formatoNumero(f.p50)} | `;
      salida += `${formatoNumero(f.p95)} | ${formatoNumero(f.p99)} | ${f.peticiones} | ${f.errores} | `;
      salida += `${errPct} | ${f.degradada ? 'Si' : 'No'} | ${f.cumpleSlo ? 'Si' : 'No'} |\n`;
    });
  } else if (MODO === 'constant') {
    salida += '| Tasa objetivo | req/s reales | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | descartadas | cumple SLO |\n';
    salida += '|---|---:|---:|---:|---:|---:|---:|---:|:--:|\n';
    evaluacion.filasEvaluadas.forEach((f) => {
      salida += `| ${f.etiqueta} | ${f.reqPerSec.toFixed(1)} | ${formatoNumero(f.p50)} | `;
      salida += `${formatoNumero(f.p95)} | ${formatoNumero(f.p99)} | ${f.peticiones} | ${f.errores} | `;
      salida += `${f.descartadas} | ${f.cumpleSlo ? 'Si' : 'No'} |\n`;
    });
  } else {
    const descartadasGlobales =
      data.metrics['dropped_iterations{scenario:ramp_rate}']?.values.count || 0;
    salida += '| Etapa (objetivo) | req/s medios | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | error % | degradacion | cumple SLO |\n';
    salida += '|---|---:|---:|---:|---:|---:|---:|---:|:--:|:--:|\n';
    evaluacion.filasEvaluadas.forEach((f) => {
      const errPct = Number.isFinite(f.tasaErrores) ? `${(f.tasaErrores * 100).toFixed(2)}%` : '-';
      salida += `| ${f.etiqueta} | ${f.reqPerSec.toFixed(1)} | ${formatoNumero(f.p50)} | `;
      salida += `${formatoNumero(f.p95)} | ${formatoNumero(f.p99)} | ${f.peticiones} | ${f.errores} | `;
      salida += `${errPct} | ${f.degradada ? 'Si' : 'No'} | ${f.cumpleSlo ? 'Si' : 'No'} |\n`;
    });
    salida += `\nIteraciones descartadas totales en la rampa: ${descartadasGlobales}.\n`;
  }

  salida += '\n### Diagnostico de capacidad (issue #187)\n\n';
  salida += `- Referencia inicial p95: ${evaluacion.referenciaP95 ? `${evaluacion.referenciaP95.toFixed(1)} ms` : 'sin muestras'}\n`;
  salida += `- Inicio de degradacion detectado: ${evaluacion.puntoDegradacion ? `${evaluacion.puntoDegradacion.etiqueta} (p95 ${formatoNumero(evaluacion.puntoDegradacion.p95)} ms, ${evaluacion.puntoDegradacion.reqPerSec.toFixed(1)} req/s)` : 'no alcanzado en el rango probado'}\n`;
  salida += `- Primer incumplimiento de SLO: ${evaluacion.puntoIncumplimientoSlo ? `${evaluacion.puntoIncumplimientoSlo.etiqueta} (p95 ${formatoNumero(evaluacion.puntoIncumplimientoSlo.p95)} ms)` : 'ninguno en el rango probado'}\n`;
  salida += `- Capacidad maxima verificada bajo SLO: ${evaluacion.capacidadBajoSlo ? `${evaluacion.capacidadBajoSlo.reqPerSec.toFixed(1)} req/s (${evaluacion.capacidadBajoSlo.etiqueta})` : 'ningun nivel cumplio el SLO'}\n`;

  const baseNombre = `saturacion_${MODO}_${endpoint.id}`;
  return {
    stdout: salida,
    [`${baseNombre}.md`]: salida,
    [`${baseNombre}.json`]: JSON.stringify(data, null, 2),
  };
}
