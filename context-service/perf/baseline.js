import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3002').replace(/\/$/, '');
const VUS = Number(__ENV.VUS || 10);
const DURATION_S = Number(__ENV.DURATION_S || 30);
const GAP_S = Number(__ENV.GAP_S || 5);
const LAT = Number(__ENV.LAT !== undefined && __ENV.LAT !== '' ? __ENV.LAT : 36.7213);
const LON = Number(__ENV.LON !== undefined && __ENV.LON !== '' ? __ENV.LON : -4.4214);
const RADIUS = Number(
  __ENV.RADIUS !== undefined && __ENV.RADIUS !== '' ? __ENV.RADIUS : 250,
);

if (!Number.isInteger(VUS) || VUS < 1) {
  throw new Error('VUS debe ser un entero mayor que cero.');
}
if (!Number.isInteger(DURATION_S) || DURATION_S < 1) {
  throw new Error('DURATION_S debe ser un entero mayor que cero.');
}
if (!Number.isInteger(GAP_S) || GAP_S < 0) {
  throw new Error('GAP_S debe ser un entero igual o mayor que cero.');
}
if (!Number.isFinite(LAT) || LAT < -90 || LAT > 90) {
  throw new Error('LAT debe ser un numero finito entre -90 y 90.');
}
if (!Number.isFinite(LON) || LON < -180 || LON > 180) {
  throw new Error('LON debe ser un numero finito entre -180 y 180.');
}
if (!Number.isFinite(RADIUS) || RADIUS < 10 || RADIUS > 2000) {
  throw new Error('RADIUS debe ser un numero finito entre 10 y 2000.');
}

function parseJsonBody(response) {
  if (!response || typeof response.body !== 'string' || response.body.length === 0) {
    return null;
  }
  try {
    return JSON.parse(response.body);
  } catch {
    return null;
  }
}

const CONTEXT_PATH = `/v1/context?lat=${encodeURIComponent(String(LAT))}&lon=${encodeURIComponent(String(LON))}&radius=${encodeURIComponent(String(RADIUS))}`;

const ENDPOINTS = [
  {
    id: 'health',
    method: 'GET',
    path: '/health',
    validatePayload: (payload) =>
      payload !== null &&
      typeof payload === 'object' &&
      payload.status === 'ok' &&
      payload.database === 'up',
  },
  {
    id: 'sources',
    method: 'GET',
    path: '/v1/sources',
    validatePayload: (payload) =>
      payload !== null &&
      typeof payload === 'object' &&
      typeof payload.generatedAt === 'string' &&
      Array.isArray(payload.sources),
  },
  {
    id: 'context',
    method: 'GET',
    path: CONTEXT_PATH,
    validatePayload: (payload) =>
      payload !== null &&
      typeof payload === 'object' &&
      payload.query !== null &&
      typeof payload.query === 'object' &&
      payload.neighbourhood !== undefined &&
      payload.population !== undefined &&
      payload.weather !== undefined &&
      payload.trafficRestrictions !== undefined &&
      payload.urbanFeatures !== undefined,
  },
];

const idsSolicitados = (__ENV.ENDPOINTS || ENDPOINTS.map((ep) => ep.id).join(','))
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);

const endpoints = idsSolicitados.map((id) => {
  const endpoint = ENDPOINTS.find((ep) => ep.id === id);
  if (!endpoint) {
    throw new Error(`Endpoint desconocido: ${id}.`);
  }
  return endpoint;
});

if (endpoints.length === 0) {
  throw new Error('ENDPOINTS debe incluir al menos un identificador.');
}

const porId = Object.fromEntries(endpoints.map((endpoint) => [endpoint.id, endpoint]));
const escenarios = {};
const umbrales = {
  http_req_failed: ['rate<0.01'],
};

endpoints.forEach((endpoint, indice) => {
  escenarios[endpoint.id] = {
    executor: 'constant-vus',
    vus: VUS,
    duration: `${DURATION_S}s`,
    startTime: `${indice * (DURATION_S + GAP_S)}s`,
    tags: { endpoint: endpoint.id },
  };

  // Umbrales objetivo RQ-4 / Q-2 para /v1/context y neutros para exponer metricas por endpoint.
  umbrales[`http_req_duration{endpoint:${endpoint.id}}`] =
    endpoint.id === 'context' ? ['p(95)<200', 'p(99)<500'] : ['max>=0'];
  umbrales[`http_reqs{endpoint:${endpoint.id}}`] = ['count>=0'];
  umbrales[`http_req_failed{endpoint:${endpoint.id}}`] = ['rate>=0'];
});

export const options = {
  scenarios: escenarios,
  thresholds: umbrales,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  const endpoint = porId[exec.scenario.name];
  const respuesta = http.request(
    endpoint.method,
    `${BASE_URL}${endpoint.path}`,
    null,
    {
      headers: { Accept: 'application/json' },
      tags: { endpoint: endpoint.id },
    },
  );
  const payload = parseJsonBody(respuesta);

  check(respuesta, {
    'estado HTTP 200': (r) => r.status === 200,
    'payload JSON valido': () => endpoint.validatePayload(payload),
  });
}

const formato = (valor) => (valor === undefined ? '-' : valor.toFixed(1));

export function handleSummary(data) {
  const filas = endpoints.map((endpoint) => {
    const duracion =
      data.metrics[`http_req_duration{endpoint:${endpoint.id}}`]?.values || {};
    const peticiones =
      data.metrics[`http_reqs{endpoint:${endpoint.id}}`]?.values.count || 0;
    const tasaErrores =
      data.metrics[`http_req_failed{endpoint:${endpoint.id}}`]?.values.rate || 0;

    return {
      endpoint: `${endpoint.method} ${endpoint.path}`,
      p50: duracion.med,
      p95: duracion['p(95)'],
      p99: duracion['p(99)'],
      peticiones,
      errores: Math.round(tasaErrores * peticiones),
      peticionesPorSegundo: peticiones / DURATION_S,
      ratio: duracion.med ? duracion['p(99)'] / duracion.med : 0,
    };
  });

  const ordenadas = [...filas].sort((a, b) => (b.p95 || 0) - (a.p95 || 0));
  let salida = `\n## Linea base context-service (${VUS} VUs, ${DURATION_S} s por endpoint)\n\n`;
  salida += `- Destino: \`${BASE_URL}\`\n`;
  salida += `- Parametros \`/v1/context\`: \`lat=${LAT}\`, \`lon=${LON}\`, \`radius=${RADIUS}\`\n`;
  salida +=
    '- Umbrales objetivo (RQ-4 / Q-2): `GET /v1/context` `p(95) < 200 ms`, `p(99) < 500 ms`, tasa global de error `< 1%`\n\n';
  salida += '| endpoint | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores |\n';
  salida += '|---|---:|---:|---:|---:|---:|\n';
  ordenadas.forEach((fila) => {
    salida += `| ${fila.endpoint} | ${formato(fila.p50)} | ${formato(fila.p95)} | ${formato(fila.p99)} | ${fila.peticiones} | ${fila.errores} |\n`;
  });

  salida += '\n### Apoyo al analisis\n\n';
  salida += '| endpoint | peticiones/s | p99/p50 |\n|---|---:|---:|\n';
  ordenadas.forEach((fila) => {
    salida += `| ${fila.endpoint} | ${fila.peticionesPorSegundo.toFixed(1)} | ${fila.ratio.toFixed(1)}x |\n`;
  });

  const masLento = ordenadas[0];
  const menorThroughput = [...filas].sort(
    (a, b) => a.peticionesPorSegundo - b.peticionesPorSegundo,
  )[0];
  salida += `\n- Mayor latencia (p95): ${masLento.endpoint}\n`;
  salida += `- Menor throughput: ${menorThroughput.endpoint}\n`;
  salida += `- Coinciden: ${masLento.endpoint === menorThroughput.endpoint ? 'Si' : 'No'}\n`;

  return {
    stdout: salida,
    'perf_baseline_resultados.md': salida,
    'perf_baseline_raw.json': JSON.stringify(data, null, 2),
  };
}
