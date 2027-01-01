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
  validateEndpoint,
} from './lib/common.js';
import {
  analizarLineaBase,
  formatoNumero,
  resumenWarmupMarkdown,
} from './lib/metricas.js';

const VUS = Number(__ENV.VUS || 10);
const DURATION_S = Number(__ENV.DURATION_S || 120);
const GAP_S = Number(__ENV.GAP_S || 10);
const BENCHMARK_HOST = __ENV.BENCHMARK_HOST || 'sin-especificar';
const REVISION = __ENV.REVISION || 'sin-especificar';

const idsSolicitados = (
  __ENV.ENDPOINTS || BENCHMARK_ENDPOINTS.map((ep) => ep.id).join(',')
)
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);

if (!Number.isInteger(VUS) || VUS < 1) {
  throw new Error('VUS debe ser un entero mayor que cero.');
}
if (!Number.isInteger(DURATION_S) || DURATION_S < 1) {
  throw new Error('DURATION_S debe ser un entero mayor que cero.');
}
if (!Number.isInteger(GAP_S) || GAP_S < 0) {
  throw new Error('GAP_S debe ser un entero igual o mayor que cero.');
}

const endpoints = idsSolicitados.map((id) => {
  const endpoint = BENCHMARK_ENDPOINTS.find((ep) => ep.id === id);
  if (!endpoint) {
    throw new Error(
      `Endpoint desconocido: ${id}. Validos: ${BENCHMARK_ENDPOINTS.map((ep) => ep.id).join(', ')}.`,
    );
  }
  validateEndpoint(endpoint, { permitirAutoLogin: true });
  return endpoint;
});

if (endpoints.length === 0) {
  throw new Error('ENDPOINTS debe incluir al menos un identificador.');
}

const warmupEndpoint =
  endpoints.length === 1 && endpoints[0].id === 'health'
    ? { id: 'health', method: 'GET', path: '/health', rolToken: 'none' }
    : { id: 'categories', method: 'GET', path: '/categories', rolToken: 'none' };

const porId = Object.fromEntries(endpoints.map((endpoint) => [endpoint.id, endpoint]));
const escenarios = {};
const umbrales = {};

endpoints.forEach((endpoint, indice) => {
  escenarios[endpoint.id] = {
    executor: 'constant-vus',
    vus: VUS,
    duration: `${DURATION_S}s`,
    startTime: `${indice * (DURATION_S + GAP_S)}s`,
    tags: { endpoint: endpoint.id, benchmark: 'true' },
  };

  // Umbrales neutros filtrados a benchmark:true para excluir siempre el warmup.
  umbrales[`http_req_duration{endpoint:${endpoint.id},benchmark:true}`] = ['max>=0'];
  umbrales[`http_reqs{endpoint:${endpoint.id},benchmark:true}`] = ['count>=0'];
  umbrales[`http_req_failed{endpoint:${endpoint.id},benchmark:true}`] = ['rate>=0'];
});

export const options = {
  scenarios: escenarios,
  thresholds: umbrales,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  const warmup = ejecutarWarmup(warmupEndpoint);

  const necesitaAdmin = endpoints.some((ep) => ep.rolToken === 'admin');
  const necesitaCitizen = endpoints.some((ep) => ep.rolToken === 'citizen');
  const tokens = asegurarTokensSetup({ necesitaAdmin, necesitaCitizen });

  let categoryIds = [];
  if (endpoints.some((ep) => ep.id === 'incident_create')) {
    categoryIds = descubrirCategoriasSetup(
      warmupEndpoint.id === 'categories' ? warmup.response : null,
    );
  }

  let incidentId = __ENV.INCIDENT_ID || '';
  if (endpoints.some((ep) => ep.requiereIncidencia) && !incidentId) {
    incidentId = descubrirIncidenciaSetup(tokens.adminToken);
  }

  esperarTrasWarmup(WARMUP_WAIT_S);

  return {
    adminToken: tokens.adminToken,
    citizenToken: tokens.citizenToken,
    categoryIds,
    incidentId,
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

export default function (datosPreparacion) {
  const endpoint = porId[exec.scenario.name];
  callBenchmarkEndpoint(
    endpoint,
    datosPreparacion,
    {},
    exec.vu.idInTest,
    exec.vu.iterationInScenario,
  );
}

export function handleSummary(data) {
  const filas = endpoints.map((endpoint) => {
    const filtro = `{endpoint:${endpoint.id},benchmark:true}`;
    const duracion = data.metrics[`http_req_duration${filtro}`]?.values || {};
    const peticiones = data.metrics[`http_reqs${filtro}`]?.values.count || 0;
    const tasaErrores = data.metrics[`http_req_failed${filtro}`]?.values.rate || 0;
    const errores = Math.round(tasaErrores * peticiones);

    return {
      id: endpoint.id,
      endpoint: `${endpoint.method} ${endpoint.path}`,
      p50: duracion.med,
      p95: duracion['p(95)'],
      p99: duracion['p(99)'],
      peticiones,
      errores,
      tasaErrores,
      peticionesPorSegundo: peticiones / DURATION_S,
      ratio: duracion.med ? duracion['p(99)'] / duracion.med : 0,
    };
  });

  const ordenadas = [...filas].sort((a, b) => (b.p95 || 0) - (a.p95 || 0));
  const analisis = analizarLineaBase(filas);

  let salida = `\n## Linea base de la API (${VUS} VUs, ${DURATION_S} s por operacion, pausa ${GAP_S} s)\n\n`;
  salida += `Equipo: ${BENCHMARK_HOST}. Revision: ${REVISION}. Alcance: monolito (sin subidas a S3).\n\n`;
  salida += resumenWarmupMarkdown(data, warmupEndpoint.method, warmupEndpoint.path, WARMUP_WAIT_S);

  salida += '### Resultados por operacion (issue #186)\n\n';
  salida += '| Operacion / endpoint | p50 (ms) | p95 (ms) | p99 (ms) | Peticiones/s | Peticiones | Errores | Error % | p99/p50 |\n';
  salida += '|---|---:|---:|---:|---:|---:|---:|---:|---:|\n';
  ordenadas.forEach((fila) => {
    salida += `| ${fila.endpoint} | ${formatoNumero(fila.p50)} | ${formatoNumero(fila.p95)} | `;
    salida += `${formatoNumero(fila.p99)} | ${fila.peticionesPorSegundo.toFixed(1)} | `;
    salida += `${fila.peticiones} | ${fila.errores} | ${(fila.tasaErrores * 100).toFixed(2)}% | `;
    salida += `${fila.ratio.toFixed(1)}x |\n`;
  });

  salida += '\n### Conclusiones automaticas (solo endpoints sin errores)\n\n';
  if (analisis.validas.length === 0) {
    salida += '- No hubo ningun endpoint con 0 errores; revisa autenticacion, conectividad y estado de la BD antes de sacar conclusiones.\n';
  } else {
    salida += `- Endpoint con mayor latencia (p95): \`${analisis.masLento.endpoint}\` (${formatoNumero(analisis.masLento.p95)} ms)\n`;
    salida += `- Endpoint con menor throughput: \`${analisis.menorThroughput.endpoint}\` (${analisis.menorThroughput.peticionesPorSegundo.toFixed(1)} req/s)\n`;
    salida += `- Coincide la operacion mas lenta con la de menor throughput?: ${analisis.coinciden ? 'Si' : 'No'}\n`;
    salida += `- Mayor dispersion p99/p50: \`${analisis.mayorRatioCola.endpoint}\` (${analisis.mayorRatioCola.ratio.toFixed(1)}x; p50 ${formatoNumero(analisis.mayorRatioCola.p50)} ms vs p99 ${formatoNumero(analisis.mayorRatioCola.p99)} ms)\n`;

    const topOptimizacion = [...analisis.validas]
      .sort((a, b) => (b.p95 || 0) - (a.p95 || 0))
      .slice(0, 3)
      .map((f) => `\`${f.endpoint}\` (p95 ${formatoNumero(f.p95)} ms)`);
    salida += `- Candidatas prioritarias de optimizacion (top p95 sano): ${topOptimizacion.join(', ')}\n`;
  }

  if (analisis.conErrores.length > 0) {
    salida += '\n### Endpoints excluidos de conclusiones por errores\n\n';
    analisis.conErrores.forEach((fila) => {
      salida += `- \`${fila.endpoint}\`: ${fila.errores} errores de ${fila.peticiones} peticiones (${(fila.tasaErrores * 100).toFixed(2)}%).\n`;
    });
  }

  return {
    stdout: salida,
    'baseline_resultados.md': salida,
    'baseline_raw.json': JSON.stringify(data, null, 2),
  };
}
