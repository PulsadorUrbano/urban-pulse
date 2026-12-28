import { ENDPOINTS, call, validateEndpoint } from './lib/common.js';

const ID_ENDPOINT = __ENV.ENDPOINT || '';
const MODO = __ENV.MODE || 'steps';
const SLO_P95 = __ENV.SLO_P95 === undefined ? 500 : Number(__ENV.SLO_P95);
const SLO_ERR = __ENV.SLO_ERR === undefined ? 0.01 : Number(__ENV.SLO_ERR);

const NIVELES_VUS = [10, 25, 50, 100];
const DURACION_NIVEL_S = 120;
const PAUSA_NIVELES_S = 10;
const TASA_CONSTANTE = __ENV.RATE === undefined ? 50 : Number(__ENV.RATE);
const DURACION_CONSTANTE_S =
  __ENV.DURATION_S === undefined ? 120 : Number(__ENV.DURATION_S);
const TASA_INICIAL_RAMPING = 10;
const DURACION_ETAPA_RAMPING_S = 60;
const OBJETIVOS_RAMPING = [25, 50, 100, 150, 200, 300];

const endpoint = ENDPOINTS.find((item) => item.id === ID_ENDPOINT);
if (!endpoint) {
  throw new Error(`ENDPOINT debe ser uno de: ${ENDPOINTS.map((item) => item.id).join(', ')}.`);
}
validateEndpoint(endpoint);

if (!['steps', 'constant', 'ramping'].includes(MODO)) {
  throw new Error('MODE debe ser steps, constant o ramping.');
}
if (!Number.isFinite(SLO_P95) || SLO_P95 <= 0) {
  throw new Error('SLO_P95 debe ser un número mayor que cero.');
}
if (!Number.isFinite(SLO_ERR) || SLO_ERR < 0 || SLO_ERR > 1) {
  throw new Error('SLO_ERR debe estar entre 0 y 1.');
}
if (
  MODO === 'constant' &&
  (!Number.isInteger(TASA_CONSTANTE) || TASA_CONSTANTE < 1)
) {
  throw new Error('RATE debe ser un entero mayor que cero.');
}
if (
  MODO === 'constant' &&
  (!Number.isInteger(DURACION_CONSTANTE_S) || DURACION_CONSTANTE_S < 1)
) {
  throw new Error('DURATION_S debe ser un entero mayor que cero.');
}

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
      tags: { level },
    };
    umbrales[`http_req_duration{level:${level}}`] = [`p(95)<${SLO_P95}`];
    umbrales[`http_req_failed{level:${level}}`] = [`rate<${SLO_ERR}`];
    umbrales[`http_reqs{level:${level}}`] = ['count>=0'];
  });
} else if (MODO === 'constant') {
  escenarios.constant_rate = {
    executor: 'constant-arrival-rate',
    rate: TASA_CONSTANTE,
    timeUnit: '1s',
    duration: `${DURACION_CONSTANTE_S}s`,
    preAllocatedVUs: 50,
    maxVUs: 300,
  };
  umbrales.http_req_duration = [`p(95)<${SLO_P95}`];
  umbrales.http_req_failed = [`rate<${SLO_ERR}`];
  umbrales.dropped_iterations = ['count==0'];
} else {
  escenarios.ramp_rate = {
    executor: 'ramping-arrival-rate',
    startRate: TASA_INICIAL_RAMPING,
    timeUnit: '1s',
    preAllocatedVUs: 50,
    maxVUs: 500,
    stages: OBJETIVOS_RAMPING.map((target) => ({
      target,
      duration: `${DURACION_ETAPA_RAMPING_S}s`,
    })),
  };
  umbrales.http_req_duration = [
    {
      threshold: `p(95)<${SLO_P95}`,
      abortOnFail: true,
      delayAbortEval: '20s',
    },
  ];
  umbrales.http_req_failed = [
    {
      threshold: `rate<${SLO_ERR}`,
      abortOnFail: true,
      delayAbortEval: '20s',
    },
  ];
}

export const options = {
  scenarios: escenarios,
  thresholds: umbrales,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  call(endpoint);
}

const formato = (valor) => (Number.isFinite(valor) ? valor.toFixed(1) : '-');

export function handleSummary(data) {
  let salida = `\n## Saturación: ${endpoint.method} ${endpoint.path} · modo ${MODO}\n\n`;
  salida += `SLO: p95 < ${SLO_P95} ms; errores < ${(SLO_ERR * 100).toFixed(2)} %.\n\n`;

  if (MODO === 'steps') {
    salida += '| VUs | req/s | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | ¿cumple SLO? |\n';
    salida += '|---:|---:|---:|---:|---:|---:|---:|:--:|\n';
    NIVELES_VUS.forEach((vus) => {
      const filtro = `{level:${vus}}`;
      const duracion = data.metrics[`http_req_duration${filtro}`]?.values || {};
      const peticiones = data.metrics[`http_reqs${filtro}`]?.values.count || 0;
      const tasaErrores = data.metrics[`http_req_failed${filtro}`]?.values.rate;
      const cumpleSlo =
        Number.isFinite(duracion['p(95)']) &&
        duracion['p(95)'] < SLO_P95 &&
        Number.isFinite(tasaErrores) &&
        tasaErrores < SLO_ERR;
      const errores = Number.isFinite(tasaErrores)
        ? Math.round(tasaErrores * peticiones)
        : 0;
      salida += `| ${vus} | ${(peticiones / DURACION_NIVEL_S).toFixed(1)} | `;
      salida += `${formato(duracion.med)} | ${formato(duracion['p(95)'])} | `;
      salida += `${formato(duracion['p(99)'])} | ${peticiones} | ${errores} | `;
      salida += `${cumpleSlo ? 'Sí' : 'No'} |\n`;
    });
    salida += '\nLa capacidad aproximada es el último nivel que cumple el SLO. Si el throughput deja de crecer al subir VUs, puede indicar saturación.\n';
  } else {
    const duracion = data.metrics.http_req_duration?.values || {};
    const peticiones = data.metrics.http_reqs?.values.count || 0;
    const tasaPeticiones = data.metrics.http_reqs?.values.rate;
    const tasaErrores = data.metrics.http_req_failed?.values.rate;
    const tasaErroresValida = Number.isFinite(tasaErrores);
    const errores = tasaErroresValida ? Math.round(tasaErrores * peticiones) : 0;
    const iteracionesDescartadas =
      data.metrics.dropped_iterations?.values.count || 0;

    salida += '| req/s reales | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | iteraciones descartadas |\n';
    salida += '|---:|---:|---:|---:|---:|---:|---:|\n';
    salida += `| ${formato(tasaPeticiones)} | ${formato(duracion.med)} | `;
    salida += `${formato(duracion['p(95)'])} | ${formato(duracion['p(99)'])} | `;
    salida += `${peticiones} | ${errores} | ${iteracionesDescartadas} |\n`;
    if (MODO === 'ramping') {
      salida += '\nSi el test se aborta por incumplir el SLO, la tasa alcanzada en ese instante orienta el límite de capacidad observado.\n';
    }
  }

  return {
    stdout: salida,
    [`saturacion_${MODO}_${endpoint.id}.md`]: salida,
  };
}
